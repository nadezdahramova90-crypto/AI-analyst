import { config } from '../config.js';
import { bitrix } from './client.js';
import { logger } from '../utils/logger.js';
import path from 'node:path';

// ⭐ КОДИРОВКА: НЕ ломаем имя, если оно уже нормальное
function fixFileNameEncoding(name) {
  if (!name) return 'файл';
  if (/[\u0400-\u04FF]/.test(name) && !name.includes('Ð') && !name.includes('Ñ')) {
    return name;
  }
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

// ⭐ Формирование описания задачи со ссылками на файлы
function formatDescription(summary, files) {
  const reqsList = (summary.reqs || []).map(r => `[*] ${r}`).join('\n');
  
  // ⭐ Определяем URL сервера
  const serverUrl = config.SERVER_PUBLIC_URL || `http://localhost:${config.PORT}`;
  logger.info('🔗 Server URL for file links', { serverUrl });
  
  // ⭐ Формируем список файлов со ссылками
  const filesList = (files || []).map(f => {
    const displayName = fixFileNameEncoding(f.originalName);
    const savedName = f.savedName || path.basename(f.path || '');
    
    // ⭐ Формируем URL файла
    const fileUrl = `${serverUrl}/uploads/final/${savedName}`;
    
    logger.info('📎 File link generated', { 
      displayName, 
      savedName,
      fileUrl 
    });
    
    // Используем BBCode для Битрикс24
    return `• [url=${fileUrl}]${displayName}[/url] (${(f.size/1024).toFixed(1)} KB)`;
  }).join('\n');

  const description = `
[b]Конфигурация 1С:[/b] ${summary.config || '—'}
[b]Суть доработки:[/b] ${summary.goal || '—'}
[b]Бизнес-цель:[/b] ${summary.business || '—'}
[b]Заявитель:[/b] ${summary.requester || '—'}
[b]Согласующий (руководитель):[/b] ${summary.approver || '—'}
[b]Срок / приоритет:[/b] ${summary.deadline || '—'}

[b]Требования:[/b]
[LIST]
${reqsList || '[*] не указаны'}
[/LIST]

${filesList ? `[b]Прикреплённые файлы:[/b]\n${filesList}` : ''}

[i]Заявка собрана ИИ-аналитиком[/i]
  `.trim();

  logger.info('📝 Description generated', { 
    length: description.length,
    filesCount: files.length,
    hasFilesSection: description.includes('Прикреплённые файлы')
  });

  return description;
}

export async function createTask(summary, files = []) {
  const title = `Доработка 1С: ${summary.config || 'не указана'}`;

  logger.info('📋 Task data prepared', { 
    title,
    responsibleId: config.BITRIX_RESPONSIBLE_ID,
    auditors: config.BITRIX_AUDITORS_IDS,
    filesCount: files.length,
    files: files.map(f => ({ 
      originalName: f.originalName, 
      savedName: f.savedName 
    }))
  });

  if (!config.BITRIX_WEBHOOK_URL || config.BITRIX_WEBHOOK_URL.trim() === '') {
    logger.warn('⚠️ ТЕСТОВЫЙ РЕЖИМ: Битрикс24 не настроен');
    const fakeId = Math.floor(Math.random() * 9000 + 1000);
    return { taskId: fakeId, title: `[ТЕСТ] ${title}` };
  }

  try {
    // ⭐ Формируем описание со ссылками на файлы
    const description = formatDescription(summary, files);

    // ⭐ Формируем поля задачи
    const fields = {
      TITLE: title.slice(0, 200),
      DESCRIPTION: description,
      RESPONSIBLE_ID: config.BITRIX_RESPONSIBLE_ID,
      TAGS: '1С,доработка,от-ИИ',
      PRIORITY: 2,
    };

    // ⭐ Добавляем наблюдателей (IT-отдел)
    if (config.BITRIX_AUDITORS_IDS && config.BITRIX_AUDITORS_IDS.length > 0) {
      const uniqueAuditors = [...new Set(config.BITRIX_AUDITORS_IDS)]
        .filter(id => id !== config.BITRIX_RESPONSIBLE_ID);
      
      if (uniqueAuditors.length > 0) {
        fields.AUDITORS = uniqueAuditors;
        logger.info('👥 IT-наблюдатели добавлены', { auditors: uniqueAuditors });
      }
    }

    // ⭐ Создаём задачу
    logger.info('🚀 Creating task in Bitrix24 via task.item.add...');
    const result = await bitrix.call('task.item.add', { fields });

    // Извлекаем ID задачи
    let taskId;
    if (typeof result.result === 'number') {
      taskId = result.result;
    } else if (typeof result.result === 'string' && !isNaN(result.result)) {
      taskId = parseInt(result.result, 10);
    } else if (result.result?.id) {
      taskId = result.result.id;
    } else if (result.result?.taskId) {
      taskId = result.result.taskId;
    }

    logger.info('✅ Bitrix task created', { taskId });

    if (!taskId) {
      throw new Error('Не удалось получить ID задачи из ответа Битрикс24');
    }

    return { taskId, title };
  } catch (err) {
    logger.error('❌ Bitrix task creation failed', { 
      error: err.message,
      code: err.code
    });
    throw err;
  }
}