import express from 'express';
import { join } from 'path';
import { requestLogger, errorHandler, notFound } from './middleware';
import { submitRouter } from './routes/submit';
import { queryRouter }  from './routes/query';
import { demoRouter }   from './routes/demo';

export function createApp() {
  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.use(requestLogger);

  app.use(express.static(join(__dirname, '..', 'public')));
  app.use('/api/submit', submitRouter);
  app.use('/api/demo',   demoRouter);
  app.use('/api',        queryRouter);

  app.get('/health', (_req, res) => res.json({ status: 'ok', ts: new Date().toISOString() }));

  app.use(notFound);
  app.use(errorHandler);

  return app;
}
