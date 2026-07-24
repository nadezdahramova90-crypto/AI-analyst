import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { saveUploadedFiles, deleteFiles } from '../services/fileService.js';
import { getSession, deleteSession } from '../services/sessionService.js';
import { extractSummary } from '../ai/client.js';
import { createTask } from '../bitrix/tasks.js';
import { ValidationError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

export const submitRouter = Router();
const upload = multer({ dest: 'uploads/tmp/' });

// ⭐ НОВАЯ СХЕМА: requester и approver вместо contact
const summarySchema = z.object({
  sessionId: z.string().min(1),
  config: z.string().min(1),
  goal: z.string().min(1),
  business: z.string().min(1),
  reqs: z.array(z.string()).min(1),
  deadline: z.string().optional(),
  requester: z.string().min(1, 'Укажите ФИО заявителя'),
  approver: z.string().min(1, 'Укажите ФИО руководителя/согласующего'),
});

submitRouter.post('/', upload.array('files', 10), async (req, res, next) => {
  let savedFiles = [];
  try {
    logger.info('📥 Submit request received', { 
      hasSummary: !!req.body.summary,
      filesCount: req.files?.length || 0
    });

    let summary;
    try {
      summary = JSON.parse(req.body.summary || '{}');
    } catch {
      throw new ValidationError('Некорректный JSON в поле summary');
    }

    const parsed = summarySchema.safeParse(summary);
    if (!parsed.success) {
      logger.error('❌ Validation failed', { errors: parsed.error.errors });
      throw new ValidationError(parsed.error.message);
    }

    logger.info('✅ Validation passed', {
      config: parsed.data.config,
      requester: parsed.data.requester,
      approver: parsed.data.approver
    });

    // Проверяем, что сессия завершена
    const session = getSession(parsed.data.sessionId);
    if (session.status !== 'ready' && !session.summary) {
      throw new ValidationError('Заявка ещё не готова к отправке');
    }

    // Сохраняем файлы
    savedFiles = await saveUploadedFiles(req.files || []);
    logger.info('📁 Files saved', { count: savedFiles.length });

    // Создаём задачу в Битрикс24
    const task = await createTask(parsed.data, savedFiles);
    logger.info('✅ Task created in Bitrix', { taskId: task.taskId });

    // Очищаем сессию
    deleteSession(parsed.data.sessionId);

    res.json({
      ok: true,
      taskId: task.taskId,
      title: task.title,
      filesCount: savedFiles.length,
      summary: parsed.data,
    });
  } catch (err) {
    logger.error('❌ Submit failed', { error: err.message });
    if (savedFiles.length > 0) await deleteFiles(savedFiles);
    next(err);
  }
});