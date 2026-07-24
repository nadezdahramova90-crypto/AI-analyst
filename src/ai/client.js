import OpenAI from 'openai';
import { config } from '../config.js';
import { CHAT_PROMPT, EXTRACTION_PROMPT } from './prompt.js';
import { logger } from '../utils/logger.js';
import { AppError } from '../utils/errors.js';

const openai = new OpenAI({
  apiKey: config.OPENAI_API_KEY,
  baseURL: config.OPENAI_BASE_URL,
});

// ЭТАП 1: Общение с пользователем
export async function chatWithUser(history, userMessage) {
  const messages = [
    { role: 'system', content: CHAT_PROMPT },
    ...history,
    { role: 'user', content: userMessage },
  ];

  try {
    logger.info('💬 Chat request to Ollama', { 
      model: config.OPENAI_MODEL,
      url: config.OPENAI_BASE_URL,
      historyLen: history.length
    });

    const completion = await openai.chat.completions.create({
      model: config.OPENAI_MODEL,
      messages,
      temperature: 0.5,
    });

    // ⭐ Подробная диагностика ответа
    const choice = completion.choices?.[0];
    const reply = choice?.message?.content;

    logger.info('📥 Ollama response', {
      hasContent: reply != null,
      contentLength: reply?.length || 0,
      finishReason: choice?.finish_reason,
      preview: reply?.substring(0, 150) || 'EMPTY'
    });

    // ⭐ Если ответ пустой — возвращаем fallback
    if (!reply || reply.trim() === '') {
      logger.warn('⚠️ Ollama вернул пустой ответ, использую fallback');
      return 'Извините, я не понял. Пожалуйста, уточните ваш вопрос.';
    }

    return reply.trim();
  } catch (err) {
    logger.error('❌ Chat failed', { error: err.message });
    throw new AppError('Не удалось получить ответ от ИИ', 502, 'AI_ERROR');
  }
}

// ЭТАП 2: Извлечение структуры из диалога
export async function extractSummary(history) {
  const dialogText = history
    .map(m => `${m.role === 'user' ? 'Пользователь' : 'Аналитик'}: ${m.content}`)
    .join('\n\n');

  const messages = [
    { role: 'system', content: EXTRACTION_PROMPT },
    { role: 'user', content: `Диалог:\n\n${dialogText}` },
  ];

  try {
    logger.info('🔍 Extraction request');

    const completion = await openai.chat.completions.create({
      model: config.OPENAI_MODEL,
      messages,
      temperature: 0.1,
    });

    const raw = completion.choices?.[0]?.message?.content || '';
    logger.info('🔍 Extraction raw', { raw: raw.substring(0, 500) });

    // Извлекаем JSON из ответа
    let jsonStr = raw;
    
    const jsonMatch = raw.match(/```json\s*([\s\S]*?)\s*```/);
    if (jsonMatch) {
      jsonStr = jsonMatch[1];
    } else {
      const braceMatch = raw.match(/\{[\s\S]*\}/);
      if (braceMatch) {
        jsonStr = braceMatch[0];
      }
    }

    const parsed = JSON.parse(jsonStr);
    
      return {
      config: parsed.config || null,
      goal: parsed.goal || null,
      business: parsed.business || null,
      reqs: Array.isArray(parsed.reqs) ? parsed.reqs.filter(Boolean) : [],
      deadline: parsed.deadline || null,
      requester: parsed.requester || null,
      approver: parsed.approver || null,
      ready: parsed.ready === true,
    };
  } catch (err) {
    logger.error('❌ Extraction failed', { error: err.message });
    throw new AppError('Не удалось извлечь данные из диалога', 500, 'EXTRACT_ERROR');
  }
}