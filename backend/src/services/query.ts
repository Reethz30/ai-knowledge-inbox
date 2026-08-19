import { searchSimilarChunks } from './vectorStore';
import { generateChatCompletion, getActiveProvider } from './openai';
import { logger } from '../utils/logger';
import { QueryRequest, QueryResponse } from '../types';

const SYSTEM_PROMPT = `You are a precise, insightful knowledge assistant answering questions based strictly on the user's saved notes and URLs.
Rules:
1. Answer the question using ONLY the provided numbered context snippets.
2. Cite your sources accurately by placing citation tags like [1], [2] at the end of relevant sentences.
3. If the context does not contain enough information to answer the question, clearly state what is missing instead of making up facts.
4. Keep answers concise, direct, and well-structured.`;

export async function processQuery(request: QueryRequest): Promise<QueryResponse> {
  const startTime = Date.now();
  const { question, topK = 5 } = request;

  if (!question || question.trim().length === 0) {
    throw new Error('Question cannot be empty');
  }

  logger.info('Processing knowledge query', { question, topK });

  const sources = await searchSimilarChunks(question, topK);
  const providerInfo = getActiveProvider();

  if (sources.length === 0) {
    return {
      answer: "Your knowledge inbox is currently empty or contains no matching content. Save a note or URL to start querying.",
      sources: [],
      question,
      provider: providerInfo.provider,
      model: providerInfo.chatModel,
      processingTimeMs: Date.now() - startTime,
    };
  }

  // Format context with clear indexing
  const context = sources
    .map((source, index) => {
      const title = source.itemTitle ? ` (${source.itemTitle})` : '';
      return `[${index + 1}] Source: ${source.itemType}${title}\n${source.content}`;
    })
    .join('\n\n---\n\n');

  const userPrompt = `Context:\n${context}\n\nQuestion: ${question}\n\nProvide a comprehensive answer based only on the context above, citing sources using [1], [2], etc.`;

  const answer = await generateChatCompletion([
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: userPrompt },
  ]);

  const processingTimeMs = Date.now() - startTime;

  logger.info('Query processed successfully', {
    question,
    sourceCount: sources.length,
    answerLength: answer.length,
    processingTimeMs,
    provider: providerInfo.provider,
  });

  return {
    answer,
    sources,
    question,
    provider: providerInfo.provider,
    model: providerInfo.chatModel,
    processingTimeMs,
  };
}