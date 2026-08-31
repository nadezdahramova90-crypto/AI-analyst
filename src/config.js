import 'dotenv/config';

// Простая конфигурация без Zod — не падает при отсутствии .env
export const config = {
  PORT: parseInt(process.env.PORT || '3000', 10),
  NODE_ENV: process.env.NODE_ENV || 'development',
  
  // Локальный ИИ
  OPENAI_API_KEY: process.env.OPENAI_API_KEY || 'no-key',
  OPENAI_MODEL: process.env.OPENAI_MODEL || 'qwen3-vl:32b',
  // Убираем типичную опечатку host/:port (иначе порт теряется и запрос идёт на :80)
  OPENAI_BASE_URL: (process.env.OPENAI_BASE_URL || 'http://localhost:11434/v1').replace(/\/:(\d+)/, ':$1'),
  
  // Битрикс24
  BITRIX_WEBHOOK_URL: process.env.BITRIX_WEBHOOK_URL || '',
  BITRIX_RESPONSIBLE_ID: parseInt(process.env.BITRIX_RESPONSIBLE_ID || '1', 10),

  // ⭐ Публичный URL сервера для ссылок на файлы
  SERVER_PUBLIC_URL: process.env.SERVER_PUBLIC_URL || '',
  
  // ⭐ НОВОЕ: ID папки для загрузки файлов (опционально)
  // Если не указан — программа попробует определить автоматически
  BITRIX_FOLDER_ID: process.env.BITRIX_FOLDER_ID 
    ? parseInt(process.env.BITRIX_FOLDER_ID, 10) 
    : null,
  
  // Лимиты
  MAX_FILE_SIZE_MB: parseInt(process.env.MAX_FILE_SIZE_MB || '10', 10),
  MAX_FILES: parseInt(process.env.MAX_FILES || '5', 10),

   // ⭐ Наблюдатели задач (IT-отдел)
  BITRIX_AUDITORS_IDS: process.env.BITRIX_AUDITORS_IDS 
    ? process.env.BITRIX_AUDITORS_IDS.split(',').map(id => parseInt(id.trim(), 10)).filter(id => !isNaN(id))
    : [],
};

// Проверка при старте
console.log('📋 Конфигурация:');
console.log('  • Порт:', config.PORT);
console.log('  • Модель ИИ:', config.OPENAI_MODEL);
console.log('  • Базовый URL ИИ:', config.OPENAI_BASE_URL);
console.log('  • Битрикс24:', config.BITRIX_WEBHOOK_URL ? '✅ настроен' : '⚠️  не настроен (тестовый режим)');
console.log('  • Папка для файлов:', config.BITRIX_FOLDER_ID || 'авто');