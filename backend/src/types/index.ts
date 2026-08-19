export type ItemType = 'note' | 'url';

export interface Item {
  id: string;
  type: ItemType;
  content: string;
  sourceUrl?: string;
  title?: string;
  metadata?: Record<string, unknown>;
  createdAt: number;
  chunkCount?: number;
}

export interface Chunk {
  id: string;
  itemId: string;
  content: string;
  embedding?: number[];
  chunkIndex: number;
  createdAt: number;
}

export interface IngestRequest {
  type: ItemType;
  content: string;
  sourceUrl?: string;
  title?: string;
}

export interface IngestResponse extends Item {
  chunksCreated: number;
}

export interface QueryRequest {
  question: string;
  topK?: number;
}

export interface SourceChunk {
  id: string;
  itemId: string;
  content: string;
  itemTitle?: string;
  itemType: ItemType;
  sourceUrl?: string;
  similarity: number;
  chunkIndex: number;
}

export interface QueryResponse {
  answer: string;
  sources: SourceChunk[];
  question: string;
  provider: 'openai' | 'local';
  model: string;
  processingTimeMs: number;
}

export interface ItemListResponse {
  items: Item[];
  total: number;
}

export interface HealthResponse {
  status: 'ok' | 'degraded';
  timestamp: number;
  provider: 'openai' | 'local';
  embeddingModel: string;
  chatModel: string;
  itemsCount: number;
  chunksCount: number;
}

export interface ApiError {
  error: string;
  message: string;
  statusCode: number;
  details?: unknown;
}