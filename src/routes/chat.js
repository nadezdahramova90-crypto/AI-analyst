import { Router } from 'express';
import { z } from 'zod';
import { chatWithUser, extractSummary } from '../ai/client.js';
import { getSession, updateSession } from '../services/sessionService.js';
import { ValidationError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

export const chatRouter = Router();

const chatSchema = z.object({
  sessionId: z.string().min(1).max(64),
  userMessage: z.string().min(1).max(4000),
});

chatRouter.post('/', async (req, res, next) => {
  try {
    const parsed = chatSchema.safeParse(req.body);
    if (!parsed.success) throw new ValidationError(parsed.error.message);

    const { sessionId, userMessage } = parsed.data;
    const session = getSession(sessionId);

    logger.info('💬 Chat request', { sessionId, userMessage: userMessage.substring(0, 50) });

    // ⭐ ЭТАП 1: Получаем ответ от ИИ
    const reply = await chatWithUser(session.history, userMessage);
    
    logger.info('💬 Reply from AI', { 
      type: typeof reply,
      length: reply?.length || 0,
      preview: reply?.substring(0, 100) || 'EMPTY'
    });

    // ⭐ ГАРАНТИРУЕМ, что reply — это непустая строка
    const message = (typeof reply === 'string' && reply.trim() !== '') 
      ? reply.trim() 
      : 'Извините, я не смог сформулировать ответ. Попробуйте ещё раз.';

    // Обновляем историю
    const newHistory = [
      ...session.history,
      { role: 'user', content: userMessage },
      { role: 'assistant', content: message },
    ];

    // ⭐ ЭТАП 2: Извлекаем структуру (каждые 4 сообщения)
    let summary = session.summary;
    let ready = false;
    let partial = session.partial || {};
    
    if (newHistory.length >= 4 && newHistory.length % 2 === 0) {
      try {
        const extracted = await extractSummary(newHistory);
        summary = extracted;
        partial = {
          config: extracted.config || '',
          goal: extracted.goal || '',
          business: extracted.business || ''
        };
        ready = extracted.ready === true;
        logger.info('🔍 Summary extracted', { ready, config: extracted.config });
      } catch (err) {
        logger.warn('⚠️ Extraction failed', { error: err.message });
      }
    }

    updateSession(sessionId, {
      history: newHistory,
      summary,
      partial,
      status: ready ? 'ready' : 'in_progress',
    });

    // ⭐ ⭐ ⭐ ФОРМИРУЕМ ОТВЕТ — ВСЕГДА С ПОЛЕМ "message" ⭐ ⭐ ⭐
    const response = {
      ok: true,
      status: ready ? 'ready' : 'in_progress',
      message: message,          // ← ОБЯЗАТЕЛЬНОЕ ПОЛЕ!
      partial: partial,
      summary: summary,
    };

    logger.info('📤 Response to frontend', { 
      hasMessage: !!response.message,
      messageLength: response.message.length,
      status: response.status
    });

    res.json(response);
  } catch (err) {
    logger.error('❌ Chat handler error', { error: err.message, stack: err.stack });
    next(err);
  }
});

chatRouter.get('/:sessionId', (req, res) => {
  const session = getSession(req.params.sessionId);
  res.json({
    ok: true,
    status: session.status || 'in_progress',
    summary: session.summary,
  });
});