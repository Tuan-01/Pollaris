import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env';
import { authRouter } from './routes/auth.routes';
import { pollRouter } from './routes/poll.routes';
import { notificationRouter } from './routes/notification.routes';
import { commentRouter } from './routes/comment.routes';
import { aiRouter } from './routes/ai.routes';
import { moderationRouter } from './routes/moderation.routes';
import { errorHandler } from './middlewares/errorHandler';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGIN }));
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/polls', pollRouter);
  app.use('/api/notifications', notificationRouter);
  app.use('/api', commentRouter);     // /api/polls/:id/comments, /api/comments/:id...
  app.use('/api', aiRouter);          // /api/polls/:id/ai-summary, /api/ai/suggest...
  app.use('/api', moderationRouter);  // /api/reports, /api/admin/...

  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'ROUTE_NOT_FOUND', message: 'Route not found' } });
  });
  app.use(errorHandler);

  return app;
}
