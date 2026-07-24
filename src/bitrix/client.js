import axios from 'axios';
import { config } from '../config.js';
import { logger } from '../utils/logger.js';
import { BitrixError } from '../utils/errors.js';

// ⭐ УМНАЯ нормализация URL вебхука
function normalizeWebhookUrl(url) {
  if (!url) return '';
  
  let clean = url.trim();
  
  // Убираем все методы из конца URL (если пользователь случайно добавил)
  const methods = [
    'task.item.add', 'tasks.task.add', 'task.item.get', 'tasks.task.get',
    'app.info', 'user.search', 'user.get', 'crm.lead.add',
    'disk.folder.uploadfile', 'task.items.getlist'
  ];
  
  for (const method of methods) {
    // Убираем метод с .json и без
    clean = clean.replace(new RegExp(`/${method}\\.json/?$`, 'i'), '/');
    clean = clean.replace(new RegExp(`/${method}/?$`, 'i'), '/');
  }
  
  // Убираем лишние слеши в конце, оставляем один
  clean = clean.replace(/\/+$/, '/');
  
  return clean;
}

const baseUrl = normalizeWebhookUrl(config.BITRIX_WEBHOOK_URL);
logger.info('🔗 Bitrix webhook URL (normalized):', { url: baseUrl });

const http = axios.create({
  baseURL: baseUrl,
  timeout: 15000,
});

// Битрикс24 ограничивает 2 запроса/сек
let lastCall = 0;

async function throttledCall(method, data) {
  const now = Date.now();
  const wait = Math.max(0, 550 - (now - lastCall));
  if (wait) await new Promise(r => setTimeout(r, wait));
  lastCall = Date.now();

  // ⭐ Формируем endpoint: метод + .json
  const endpoint = `${method}.json`;
  const fullUrl = `${baseUrl}${endpoint}`;
  
  try {
    logger.info('📡 Bitrix request', { 
      method, 
      fullUrl,
      paramsPreview: JSON.stringify(data).substring(0, 150)
    });
    
    const res = await http.post(endpoint, data);
    
    if (res.data && res.data.error) {
      throw new BitrixError(res.data.error_description || res.data.error);
    }
    
    logger.info('✅ Bitrix response OK', { method });
    return res.data;
  } catch (err) {
    logger.error('❌ Bitrix call failed', { 
      method, 
      fullUrl,
      status: err.response?.status,
      error: err.message,
      responseData: err.response?.data
    });
    
    if (err instanceof BitrixError) throw err;
    
    if (err.response?.status === 404) {
      throw new BitrixError(
        `Метод "${method}" не найден (404). URL: ${fullUrl}. Проверьте вебхук в Битрикс24.`
      );
    }
    if (err.response?.status === 401 || err.response?.status === 403) {
      throw new BitrixError(
        'Нет прав доступа. В вебхуке должны быть включены права на "Задачи".'
      );
    }
    if (err.response?.status === 400) {
      throw new BitrixError(
        `Некорректные параметры: ${JSON.stringify(err.response.data?.error_description || err.response.data)}`
      );
    }
    
    throw new BitrixError(`Ошибка связи с Битрикс24: ${err.message}`);
  }
}

// ⭐ Поиск пользователя по ФИО в Битрикс24
export async function findUserByFullName(fullName) {
  if (!fullName || fullName.trim() === '') return null;
  
  try {
    // Разбиваем ФИО на части для поиска
    const parts = fullName.trim().split(/\s+/);
    const searchQuery = parts.slice(0, 2).join(' '); // Берём имя и фамилию
    
    logger.info('🔍 Searching user by name', { fullName, searchQuery });
    
    const response = await bitrix.call('user.search', {
      query: searchQuery,
      fields: ['ID', 'NAME', 'LAST_NAME', 'SECOND_NAME', 'EMAIL']
    });
    
    const users = response.result || [];
    
    if (users.length === 0) {
      logger.warn('⚠️ User not found', { fullName, searchQuery });
      return null;
    }
    
    // Ищем точное совпадение по фамилии (первая часть ФИО обычно фамилия)
    const lastName = parts[0]?.toLowerCase();
    const exactMatch = users.find(u => 
      u.LAST_NAME?.toLowerCase() === lastName
    );
    
    const selectedUser = exactMatch || users[0];
    
    logger.info('✅ User found', { 
      userId: selectedUser.ID,
      name: `${selectedUser.LAST_NAME} ${selectedUser.NAME}`,
      email: selectedUser.EMAIL
    });
    
    return {
      id: selectedUser.ID,
      name: `${selectedUser.LAST_NAME} ${selectedUser.NAME}`,
      email: selectedUser.EMAIL
    };
  } catch (err) {
    logger.error('❌ Failed to search user', { 
      fullName, 
      error: err.message 
    });
    return null;
  }
}
export const bitrix = {
  call: throttledCall,
};