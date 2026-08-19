import { getDb } from '../db/connection';
import { generateEmbedding } from './openai';
import { chunkText } from '../utils/chunking';
import { logger } from '../utils/logger';
import { v4 as uuidv4 } from 'uuid';
import { Item, SourceChunk } from '../types';

function serializeEmbedding(embedding: number[]): Uint8Array {
  const floatArray = new Float32Array(embedding);
  return new Uint8Array(floatArray.buffer, floatArray.byteOffset, floatArray.byteLength);
}

function deserializeEmbedding(buffer: Uint8Array | Buffer): number[] {
  const u8 = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const floatArray = new Float32Array(u8.buffer, u8.byteOffset, u8.byteLength / 4);
  return Array.from(floatArray);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }

  if (normA === 0 || normB === 0) return 0;
  return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
}

export async function storeItemWithChunks(item: Item, contentToChunk: string): Promise<number> {
  const db = getDb();
  const chunks = chunkText(contentToChunk);

  const insertItem = db.prepare(`
    INSERT INTO items (id, type, content, source_url, title, metadata, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);

  insertItem.run(
    item.id,
    item.type,
    item.content,
    item.sourceUrl || null,
    item.title || null,
    JSON.stringify(item.metadata || {}),
    item.createdAt
  );

  const insertChunk = db.prepare(`
    INSERT INTO chunks (id, item_id, content, embedding, chunk_index, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  for (const chunk of chunks) {
    const embedding = await generateEmbedding(chunk.content);
    const chunkId = uuidv4();
    const serialized = serializeEmbedding(embedding);

    insertChunk.run(
      chunkId,
      item.id,
      chunk.content,
      serialized,
      chunk.index,
      Date.now()
    );
  }

  logger.info('Stored item with chunks in SQLite', { itemId: item.id, chunkCount: chunks.length });
  return chunks.length;
}

export async function searchSimilarChunks(query: string, topK: number = 5): Promise<SourceChunk[]> {
  const db = getDb();
  const queryEmbedding = await generateEmbedding(query);

  const rows = db.prepare(`
    SELECT c.id, c.item_id, c.content, c.embedding, c.chunk_index,
           i.type, i.title, i.source_url
    FROM chunks c
    JOIN items i ON c.item_id = i.id
    WHERE c.embedding IS NOT NULL
  `).all() as Array<{
    id: string;
    item_id: string;
    content: string;
    embedding: Uint8Array | Buffer;
    chunk_index: number;
    type: 'note' | 'url';
    title: string | null;
    source_url: string | null;
  }>;

  const results: SourceChunk[] = rows
    .map(row => {
      const chunkVec = deserializeEmbedding(row.embedding);
      const similarity = cosineSimilarity(queryEmbedding, chunkVec);
      return {
        id: row.id,
        itemId: row.item_id,
        content: row.content,
        itemTitle: row.title || undefined,
        itemType: row.type,
        sourceUrl: row.source_url || undefined,
        similarity: Math.round(similarity * 10000) / 10000,
        chunkIndex: row.chunk_index,
      };
    })
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, topK);

  logger.debug('Vector search completed', { 
    totalScanned: rows.length, 
    returnedCount: results.length, 
    topScore: results[0]?.similarity 
  });

  return results;
}

export function getAllItems(): Item[] {
  const db = getDb();
  const rows = db.prepare(`
    SELECT i.id, i.type, i.content, i.source_url, i.title, i.metadata, i.created_at,
           COUNT(c.id) as chunk_count
    FROM items i
    LEFT JOIN chunks c ON i.id = c.item_id
    GROUP BY i.id
    ORDER BY i.created_at DESC
  `).all() as Array<{
    id: string;
    type: 'note' | 'url';
    content: string;
    source_url: string | null;
    title: string | null;
    metadata: string;
    created_at: number;
    chunk_count: number;
  }>;

  return rows.map(row => ({
    id: row.id,
    type: row.type,
    content: row.content,
    sourceUrl: row.source_url || undefined,
    title: row.title || undefined,
    metadata: row.metadata ? JSON.parse(row.metadata) : {},
    createdAt: row.created_at,
    chunkCount: Number(row.chunk_count || 0),
  }));
}

export function getItemById(id: string): Item | null {
  const db = getDb();
  const row = db.prepare(`
    SELECT i.id, i.type, i.content, i.source_url, i.title, i.metadata, i.created_at,
           COUNT(c.id) as chunk_count
    FROM items i
    LEFT JOIN chunks c ON i.id = c.item_id
    WHERE i.id = ?
    GROUP BY i.id
  `).get(id) as {
    id: string;
    type: 'note' | 'url';
    content: string;
    source_url: string | null;
    title: string | null;
    metadata: string;
    created_at: number;
    chunk_count: number;
  } | undefined;

  if (!row) return null;

  return {
    id: row.id,
    type: row.type,
    content: row.content,
    sourceUrl: row.source_url || undefined,
    title: row.title || undefined,
    metadata: row.metadata ? JSON.parse(row.metadata) : {},
    createdAt: row.created_at,
    chunkCount: Number(row.chunk_count || 0),
  };
}

export function deleteItem(id: string): boolean {
  const db = getDb();
  // Manually delete chunks first to ensure integrity even if foreign keys are not enabled
  db.prepare('DELETE FROM chunks WHERE item_id = ?').run(id);
  const result = db.prepare('DELETE FROM items WHERE id = ?').run(id) as { changes: number };
  return result.changes > 0;
}

export function getDatabaseStats(): { itemsCount: number; chunksCount: number } {
  const db = getDb();
  const itemsRow = db.prepare('SELECT COUNT(*) as count FROM items').get() as { count: number };
  const chunksRow = db.prepare('SELECT COUNT(*) as count FROM chunks').get() as { count: number };
  return {
    itemsCount: Number(itemsRow?.count || 0),
    chunksCount: Number(chunksRow?.count || 0),
  };
}