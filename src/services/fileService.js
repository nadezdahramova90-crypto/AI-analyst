import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { logger } from '../utils/logger.js';

const UPLOAD_DIR = 'uploads';
const TMP_DIR = path.join(UPLOAD_DIR, 'tmp');
export const FINAL_DIR = path.join(UPLOAD_DIR, 'final');

// Создаём папки при старте
for (const dir of [UPLOAD_DIR, TMP_DIR, FINAL_DIR]) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

// ⭐ ИСПРАВЛЕНИЕ КОДИРОВКИ имени файла
function fixFileNameEncoding(name) {
  if (!name) return 'файл';
  try {
    const restored = Buffer.from(name, 'latin1').toString('utf8');
    if (!restored.includes('Ð') && !restored.includes('Ñ')) {
      return restored;
    }
    return name;
  } catch {
    return name;
  }
}

// Сохранить загруженные файлы
export async function saveUploadedFiles(files) {
  if (!files || files.length === 0) return [];

  const saved = [];
  for (const f of files) {
    try {
      // ⭐ ИСПРАВЛЕНИЕ КОДИРОВКИ
      let originalName = f.originalname;
      try {
        const restored = Buffer.from(originalName, 'latin1').toString('utf8');
        if (!restored.includes('Ð') && !restored.includes('Ñ') && !restored.includes('¿')) {
          originalName = restored;
        }
      } catch (err) {
        logger.warn('⚠️ Could not fix filename encoding', { 
          original: f.originalname,
          error: err.message 
        });
      }

      // ASCII-имя на диске: пробелы и кириллица ломают BBCode-ссылки в Битрикс24
      const ext = path.extname(originalName).toLowerCase();
      const safeExt = /^\.[a-z0-9]{1,8}$/.test(ext) ? ext : '';
      const savedName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${safeExt}`;
      const finalPath = path.join(FINAL_DIR, savedName);
      
      fs.copyFileSync(f.path, finalPath);
      
      try {
        fs.unlinkSync(f.path);
      } catch (unlinkErr) {
        logger.warn('⚠️ Could not delete temp file', { file: f.path });
      }

      saved.push({
        path: finalPath,
        originalName: originalName,
        savedName: savedName,  // ⭐ НОВОЕ ПОЛЕ: имя файла на диске
        mime: f.mimetype,
        size: f.size,
      });

      logger.info('📁 File saved', { 
        originalName,
        savedName,
        size: f.size 
      });
    } catch (err) {
      logger.error('❌ Failed to save file', { 
        file: f.originalname, 
        error: err.message 
      });
    }
  }
  return saved;
}

// Удалить файлы
export async function deleteFiles(files) {
  for (const f of files) {
    try {
      if (fs.existsSync(f.path)) {
        fs.unlinkSync(f.path);
      }
    } catch (err) {
      logger.warn('⚠️ Failed to delete file', { 
        file: f.path, 
        error: err.message 
      });
    }
  }
}

/** Находит файл по точному имени или по префиксу timestamp- (для старых ссылок из Битрикс). */
export function resolveFinalFile(requestedName) {
  if (!requestedName) return null;
  const finalDir = path.resolve(FINAL_DIR);
  const base = path.basename(requestedName);
  const exact = path.resolve(finalDir, base);
  if (exact.startsWith(finalDir + path.sep) && fs.existsSync(exact) && fs.statSync(exact).isFile()) {
    return exact;
  }
  const ts = base.match(/^(\d{13}-)/);
  if (!ts || !fs.existsSync(finalDir)) return null;
  const matches = fs.readdirSync(finalDir).filter((f) => f.startsWith(ts[1]));
  if (matches.length !== 1) return null;
  return path.join(finalDir, matches[0]);
}