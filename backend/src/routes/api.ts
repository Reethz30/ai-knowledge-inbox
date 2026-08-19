import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { ingestContent } from '../services/ingestion';
import { processQuery } from '../services/query';
import { getAllItems, getItemById, deleteItem, getDatabaseStats } from '../services/vectorStore';
import { getActiveProvider } from '../services/openai';
import { logger } from '../utils/logger';
import { IngestRequest, QueryRequest, ApiError, HealthResponse } from '../types';

const router = Router();

const ingestSchema = z.object({
  type: z.enum(['note', 'url']),
  content: z.string().min(1, 'Content is required').max(100000, 'Content exceeds 100,000 characters limit'),
  sourceUrl: z.string().url('Invalid URL format').optional().or(z.literal('')),
  title: z.string().max(500).optional().or(z.literal('')),
});

const querySchema = z.object({
  question: z.string().min(1, 'Question cannot be empty').max(2000, 'Question too long'),
  topK: z.number().int().min(1).max(20).optional(),
});

function validateBody<T>(schema: z.ZodSchema<T>) {
  return (req: Request, res: Response, next: NextFunction) => {
    const result = schema.safeParse(req.body);
    if (!result.success) {
      const error: ApiError = {
        error: 'ValidationError',
        message: 'Invalid request parameters',
        statusCode: 400,
        details: result.error.flatten().fieldErrors,
      };
      return res.status(400).json(error);
    }
    req.body = result.data;
    next();
  };
}

function asyncHandler(fn: (req: Request, res: Response, next: NextFunction) => Promise<unknown> | void) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

// 1. Ingest content (Note or URL)
router.post('/ingest', validateBody(ingestSchema), asyncHandler(async (req: Request, res: Response) => {
  const ingestRequest = req.body as IngestRequest;
  const item = await ingestContent(ingestRequest);
  res.status(201).json(item);
}));

// 2. List all saved items
router.get('/items', asyncHandler(async (_req: Request, res: Response) => {
  const items = getAllItems();
  res.json({ items, total: items.length });
}));

// 3. Get single item by ID
router.get('/items/:id', asyncHandler(async (req: Request, res: Response) => {
  const item = getItemById(req.params.id);
  if (!item) {
    const error: ApiError = {
      error: 'NotFound',
      message: `Item with ID ${req.params.id} not found`,
      statusCode: 404,
    };
    return res.status(404).json(error);
  }
  res.json(item);
}));

// 4. Delete item by ID
router.delete('/items/:id', asyncHandler(async (req: Request, res: Response) => {
  const deleted = deleteItem(req.params.id);
  if (!deleted) {
    const error: ApiError = {
      error: 'NotFound',
      message: `Item with ID ${req.params.id} not found`,
      statusCode: 404,
    };
    return res.status(404).json(error);
  }
  res.status(204).send();
}));

// 5. Query RAG pipeline
router.post('/query', validateBody(querySchema), asyncHandler(async (req: Request, res: Response) => {
  const queryRequest = req.body as QueryRequest;
  const response = await processQuery(queryRequest);
  res.json(response);
}));

// 6. System health & diagnostics
router.get('/health', (_req: Request, res: Response) => {
  const providerInfo = getActiveProvider();
  const stats = getDatabaseStats();

  const healthData: HealthResponse = {
    status: 'ok',
    timestamp: Date.now(),
    provider: providerInfo.provider,
    embeddingModel: providerInfo.embeddingModel,
    chatModel: providerInfo.chatModel,
    itemsCount: stats.itemsCount,
    chunksCount: stats.chunksCount,
  };

  res.json(healthData);
});

// 7. Database stats
router.get('/stats', (_req: Request, res: Response) => {
  const stats = getDatabaseStats();
  res.json(stats);
});

export default router;