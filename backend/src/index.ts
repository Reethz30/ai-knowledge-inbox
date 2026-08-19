import express from 'express';
import cors from 'cors';
import { env } from './config';
import { logger } from './utils/logger';
import apiRoutes from './routes/api';
import { closeDb } from './db/connection';

const app = express();

app.use(cors());
app.use(express.json({ limit: '1mb' }));

app.use((req, _res, next) => {
  logger.debug('Incoming request', { method: req.method, path: req.path });
  next();
});

app.use('/api', apiRoutes);
app.use('/', apiRoutes);

app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  logger.error('Unhandled error', { error: err.message, stack: err.stack });
  
  const statusCode = (err as any).statusCode || 500;
  const message = env.nodeEnv === 'production' ? 'Internal server error' : err.message;
  
  res.status(statusCode).json({
    error: 'InternalServerError',
    message,
    statusCode,
  });
});

const server = app.listen(env.port, () => {
  logger.info('Server started', { port: env.port, env: env.nodeEnv });
});

process.on('SIGTERM', () => {
  logger.info('SIGTERM received, shutting down gracefully');
  server.close(() => {
    closeDb();
    process.exit(0);
  });
});

process.on('SIGINT', () => {
  logger.info('SIGINT received, shutting down gracefully');
  server.close(() => {
    closeDb();
    process.exit(0);
  });
});

export default app;