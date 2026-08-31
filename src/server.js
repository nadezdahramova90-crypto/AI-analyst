import express from 'express';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config } from './config.js';
import { chatRouter } from './routes/chat.js';
import { submitRouter } from './routes/submit.js';
import { errorHandler } from './utils/errors.js';
import { logger } from './utils/logger.js';
import { resolveFinalFile } from './services/fileService.js';
import fs from 'node:fs';

const app = express();
// Traefik/Dokploy передаёт X-Forwarded-For — без этого rate-limit падает и чат не доходит до модели
app.set('trust proxy', 1);

// Определяем путь к папке public
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicPath = path.join(__dirname, '..', 'public');

// Базовые middleware
app.use(cors());
app.use(express.json({ limit: '1mb' }));

// ⭐ РАЗДАЧА СТАТИКИ из папки public
app.use(express.static(publicPath));

// Rate limiting
const limiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api/', limiter);

// Healthcheck
app.get('/health', (req, res) => res.json({ ok: true, uptime: process.uptime() }));

// API-роуты
app.use('/api/chat', chatRouter);
app.use('/api/submit', submitRouter);

app.get(/^\/uploads\/final\/(.+)$/, (req, res, next) => {
  let requested = req.params[0] || '';
  try {
    requested = decodeURIComponent(requested);
  } catch {
    // оставляем как есть, если уже декодировано
  }
  const filePath = resolveFinalFile(requested);
  if (!filePath) return next();
  res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(filePath))}`);
  res.sendFile(path.resolve(filePath), (err) => {
    if (err) next(err);
  });
});
app.use('/uploads', express.static('uploads'));

// ⭐ Главная страница — отдаём index.html
app.get('/', (req, res) => {
  res.sendFile(path.join(publicPath, 'index.html'));
});

// Обработка ошибок
app.use(errorHandler);

app.listen(config.PORT, () => {
  logger.info(`Server started on http://localhost:${config.PORT}`, { env: config.NODE_ENV });
});
// ⭐ АВТООЧИСТКА СТАРЫХ ФАЙЛОВ

const FINAL_DIR = path.join('uploads', 'final');
const MAX_AGE_DAYS = 30; // Хранить файлы 30 дней

function cleanupOldFiles() {
  if (!fs.existsSync(FINAL_DIR)) return;

  const now = Date.now();
  const maxAge = MAX_AGE_DAYS * 24 * 60 * 60 * 1000; // 30 дней в мс

  const files = fs.readdirSync(FINAL_DIR);
  let deletedCount = 0;

  for (const file of files) {
    const filePath = path.join(FINAL_DIR, file);
    try {
      const stats = fs.statSync(filePath);
      if (now - stats.mtimeMs > maxAge) {
        fs.unlinkSync(filePath);
        deletedCount++;
      }
    } catch (err) {
      console.error(`Ошибка при удалении ${file}:`, err.message);
    }
  }

  if (deletedCount > 0) {
    console.log(` Удалено старых файлов: ${deletedCount}`);
  }
}

// Запускаем очистку при старте и каждые 24 часа
cleanupOldFiles();
setInterval(cleanupOldFiles, 24 * 60 * 60 * 1000);