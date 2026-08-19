import { v4 as uuidv4 } from 'uuid';
import { storeItemWithChunks } from './vectorStore';
import { extractTextFromHtml } from '../utils/chunking';
import { logger } from '../utils/logger';
import { Item, IngestRequest, IngestResponse } from '../types';

export async function ingestContent(request: IngestRequest): Promise<IngestResponse> {
  const { type, content, sourceUrl, title } = request;
  const now = Date.now();
  const id = uuidv4();

  let processedContent = content ? content.trim() : '';
  let processedTitle = title ? title.trim() : '';
  let processedSourceUrl = sourceUrl ? sourceUrl.trim() : undefined;
  let contentType = 'text/plain';

  if (type === 'url') {
    const targetUrl = sourceUrl || content;
    if (!targetUrl || !targetUrl.startsWith('http')) {
      throw new Error('A valid HTTP/HTTPS URL is required for URL ingestion');
    }

    try {
      logger.info('Fetching URL content server-side', { url: targetUrl });
      const response = await fetch(targetUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 AI-Knowledge-Inbox/1.0',
          'Accept': 'text/html,application/xhtml+xml,text/plain,application/json;q=0.9,*/*;q=0.8',
        },
        signal: AbortSignal.timeout(10000),
      });

      if (!response.ok) {
        throw new Error(`Remote server responded with HTTP ${response.status} (${response.statusText})`);
      }

      contentType = response.headers.get('content-type') || 'text/html';
      const rawText = await response.text();

      if (contentType.includes('text/html') || rawText.includes('<html') || rawText.includes('<body')) {
        processedContent = extractTextFromHtml(rawText);

        if (!processedTitle) {
          const titleMatch = rawText.match(/<title[^>]*>([^<]+)<\/title>/i);
          if (titleMatch && titleMatch[1]) {
            processedTitle = titleMatch[1].trim().replace(/\s+/g, ' ');
          }
        }
      } else {
        processedContent = rawText.trim();
      }

      if (!processedTitle) {
        try {
          const parsedUrl = new URL(targetUrl);
          processedTitle = parsedUrl.hostname + (parsedUrl.pathname !== '/' ? parsedUrl.pathname : '');
        } catch {
          processedTitle = targetUrl;
        }
      }

      processedSourceUrl = targetUrl;
    } catch (error) {
      logger.error('Failed to fetch URL content', { url: targetUrl, error: String(error) });
      throw new Error(`Failed to fetch URL content: ${error instanceof Error ? error.message : 'Network error'}`);
    }
  }

  if (!processedContent || processedContent.trim().length === 0) {
    throw new Error('Content is empty or could not be extracted');
  }

  const item: Item = {
    id,
    type,
    content: processedContent,
    sourceUrl: processedSourceUrl,
    title: processedTitle || (type === 'note' ? 'Untitled Note' : 'Untitled URL'),
    metadata: {
      originalLength: (content || '').length,
      processedLength: processedContent.length,
      contentType,
      source: type === 'url' ? 'web-scraper' : 'user-note',
    },
    createdAt: now,
  };

  const chunksCreated = await storeItemWithChunks(item, processedContent);
  item.chunkCount = chunksCreated;

  logger.info('Content successfully ingested', { 
    id, 
    type, 
    title: item.title, 
    contentLength: processedContent.length, 
    chunksCreated 
  });

  return {
    ...item,
    chunksCreated,
  };
}