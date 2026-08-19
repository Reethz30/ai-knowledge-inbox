import { config } from 'dotenv';
import { resolve } from 'node:path';

// Load .env from backend directory or current working directory
config({ path: resolve(process.cwd(), '.env') });
config({ path: resolve(process.cwd(), 'backend/.env') });

export const env = {
  port: parseInt(process.env.PORT || '3001', 10),
  openaiApiKey: process.env.OPENAI_API_KEY ? process.env.OPENAI_API_KEY.trim() : '',
  openaiEmbeddingModel: process.env.OPENAI_EMBEDDING_MODEL || 'text-embedding-3-small',
  openaiChatModel: process.env.OPENAI_CHAT_MODEL || 'gpt-4o-mini',
  chunkSize: parseInt(process.env.CHUNK_SIZE || '500', 10),
  chunkOverlap: parseInt(process.env.CHUNK_OVERLAP || '60', 10),
  topK: parseInt(process.env.TOP_K || '5', 10),
  nodeEnv: process.env.NODE_ENV || 'development',
};

export const hasOpenAiKey = Boolean(
  env.openaiApiKey && 
  env.openaiApiKey.startsWith('sk-') && 
  !env.openaiApiKey.includes('your_openai_api_key')
);