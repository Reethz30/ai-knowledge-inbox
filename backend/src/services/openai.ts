import OpenAI from 'openai';
import { env, hasOpenAiKey } from '../config';
import { logger } from '../utils/logger';

let openaiClient: OpenAI | null = null;

function getOpenAiClient(): OpenAI | null {
  if (!openaiClient && hasOpenAiKey) {
    openaiClient = new OpenAI({
      apiKey: env.openaiApiKey,
    });
  }
  return openaiClient;
}

export function getActiveProvider(): { provider: 'openai' | 'local'; embeddingModel: string; chatModel: string } {
  if (hasOpenAiKey) {
    return {
      provider: 'openai',
      embeddingModel: env.openaiEmbeddingModel,
      chatModel: env.openaiChatModel,
    };
  }
  return {
    provider: 'local',
    embeddingModel: 'local-ngram-tfidf-384d',
    chatModel: 'local-extractive-synthesizer',
  };
}

const COMMON_STOPWORDS = new Set([
  'the', 'is', 'at', 'which', 'on', 'a', 'an', 'this', 'by', 'with', 'and', 'or', 'in', 'for', 
  'of', 'to', 'from', 'that', 'it', 'as', 'are', 'was', 'were', 'be', 'been', 'being', 'have', 
  'has', 'had', 'do', 'does', 'did', 'but', 'if', 'then', 'else', 'when', 'up', 'down', 'out'
]);

/**
 * Deterministic, normalized 384-dimension semantic vectorizer for local/fallback mode.
 * Computes hash-binned word frequencies and character 3-grams with sub-linear TF scaling.
 */
function generateLocalEmbedding(text: string): number[] {
  const DIMENSIONS = 384;
  const vector = new Float32Array(DIMENSIONS);
  const normalized = text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ');
  const words = normalized.split(/\s+/).filter(w => w.length > 1);

  // Unigram & Bigram hash features with stopword handling
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    const isStopword = COMMON_STOPWORDS.has(word);
    const weight = isStopword ? 0.15 : 1.5;

    let hash = 5381;
    for (let j = 0; j < word.length; j++) {
      hash = ((hash << 5) + hash) + word.charCodeAt(j);
    }
    const idx = Math.abs(hash) % DIMENSIONS;
    vector[idx] += weight;

    // Bigram
    if (i > 0) {
      const prevWord = words[i - 1];
      const isBigramStopword = isStopword && COMMON_STOPWORDS.has(prevWord);
      const biWeight = isBigramStopword ? 0.2 : 2.5;

      const bigram = `${prevWord}_${word}`;
      let biHash = 5381;
      for (let j = 0; j < bigram.length; j++) {
        biHash = ((biHash << 5) + biHash) + bigram.charCodeAt(j);
      }
      const biIdx = Math.abs(biHash) % DIMENSIONS;
      vector[biIdx] += biWeight;
    }
  }

  // Character 3-grams for subword similarity
  for (let i = 0; i < normalized.length - 2; i++) {
    const tri = normalized.slice(i, i + 3);
    let triHash = 5381;
    for (let j = 0; j < 3; j++) {
      triHash = ((triHash << 5) + triHash) + tri.charCodeAt(j);
    }
    const triIdx = Math.abs(triHash) % DIMENSIONS;
    vector[triIdx] += 0.25;
  }

  // Sublinear scaling and L2 normalization
  let norm = 0;
  for (let i = 0; i < DIMENSIONS; i++) {
    if (vector[i] > 0) {
      vector[i] = 1 + Math.log(vector[i]);
      norm += vector[i] * vector[i];
    }
  }

  norm = Math.sqrt(norm);
  if (norm > 0) {
    for (let i = 0; i < DIMENSIONS; i++) {
      vector[i] /= norm;
    }
  }

  return Array.from(vector);
}

export async function generateEmbedding(text: string): Promise<number[]> {
  const client = getOpenAiClient();

  if (!client) {
    return generateLocalEmbedding(text);
  }

  try {
    const response = await client.embeddings.create({
      model: env.openaiEmbeddingModel,
      input: text.slice(0, 8000),
      encoding_format: 'float',
    });

    return response.data[0].embedding;
  } catch (error) {
    logger.warn('OpenAI embedding failed, falling back to local vectorizer', { error: String(error) });
    return generateLocalEmbedding(text);
  }
}

export async function generateChatCompletion(
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  options?: { temperature?: number; maxTokens?: number }
): Promise<string> {
  const client = getOpenAiClient();

  if (!client) {
    return generateLocalSynthesis(messages);
  }

  try {
    const response = await client.chat.completions.create({
      model: env.openaiChatModel,
      messages,
      temperature: options?.temperature ?? 0.2,
      max_tokens: options?.maxTokens ?? 1000,
    });

    return response.choices[0]?.message?.content || '';
  } catch (error) {
    logger.warn('OpenAI chat completion failed, falling back to local synthesizer', { error: String(error) });
    return generateLocalSynthesis(messages);
  }
}

const BOILERPLATE_PATTERNS = [
  /terms of use/i,
  /privacy policy/i,
  /all rights reserved/i,
  /cookie policy/i,
  /wikipedia is a registered/i,
  /page was last edited/i,
  /sister project/i,
  /disclaimers/i,
  /contact us/i,
  /donate/i,
  /creative commons/i,
  /toggle the table of contents/i,
  /jump to content/i,
  /main menu/i
];

function isBoilerplate(text: string): boolean {
  return BOILERPLATE_PATTERNS.some(p => p.test(text));
}

/**
 * Local extractive context synthesizer for zero-config offline/demo testing.
 */
function generateLocalSynthesis(
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>
): string {
  const userMessage = messages.find(m => m.role === 'user')?.content || '';
  
  // Extract context and question
  const contextMatch = userMessage.match(/Context:\s*([\s\S]*?)\s*Question:\s*([\s\S]*?)(?:\n\nAnswer|$)/i);
  const context = contextMatch ? contextMatch[1] : userMessage;
  const question = contextMatch ? contextMatch[2].trim() : '';

  if (!context || context.trim().length === 0) {
    return "I couldn't find relevant information in your knowledge base to answer this question.";
  }

  // Parse source chunks
  const chunkBlocks = context.split(/\[(\d+)\]\s+/).filter(Boolean);
  const sources: Array<{ index: number; content: string }> = [];

  for (let i = 0; i < chunkBlocks.length; i += 2) {
    const num = parseInt(chunkBlocks[i], 10);
    const content = chunkBlocks[i + 1] || '';
    if (!isNaN(num) && content) {
      sources.push({ index: num, content: content.trim() });
    }
  }

  if (sources.length === 0) {
    return `Based on the retrieved context: ${context.slice(0, 300)}... [1]`;
  }

  // Extract key non-stopword query terms
  const queryTerms = question
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 2 && !COMMON_STOPWORDS.has(w));

  interface ScoredSentence {
    text: string;
    sourceIndex: number;
    score: number;
  }

  const scoredSentences: ScoredSentence[] = [];

  for (const src of sources) {
    const sentences = src.content
      .split(/(?<=[.!?])\s+/)
      .map(s => s.trim())
      .filter(s => s.length > 20 && !isBoilerplate(s));

    for (const sent of sentences) {
      const lower = sent.toLowerCase();
      let matchScore = 0;

      for (const term of queryTerms) {
        if (lower.includes(term)) {
          matchScore += 2;
        }
      }

      // Bonus for structural definition phrases
      if (/is a|refers to|defined as|allows for|consists of|examples are|designed to|used to/i.test(sent)) {
        matchScore += 1;
      }

      scoredSentences.push({
        text: sent,
        sourceIndex: src.index,
        score: matchScore,
      });
    }
  }

  // Sort by relevance score descending
  scoredSentences.sort((a, b) => b.score - a.score);

  // Take top 3 to 5 unique sentences across sources
  const selected: ScoredSentence[] = [];
  const seenTexts = new Set<string>();

  for (const item of scoredSentences) {
    const normalizedPrefix = item.text.slice(0, 40).toLowerCase();
    if (!seenTexts.has(normalizedPrefix)) {
      seenTexts.add(normalizedPrefix);
      selected.push(item);
      if (selected.length >= 4) break;
    }
  }

  if (selected.length === 0) {
    // Fallback: take first clean non-boilerplate sentence
    const firstClean = sources[0]?.content.split(/(?<=[.!?])\s+/).find(s => !isBoilerplate(s));
    if (firstClean) {
      return `Based on your saved knowledge:\n\n${firstClean.trim()} [1]`;
    }
    return "I couldn't find specific details directly answering your question in the retrieved excerpts.";
  }

  // Format synthesized points
  const points = selected.map(item => `• ${item.text.trim()} [${item.sourceIndex}]`);

  return `Based on your saved knowledge:\n\n${points.join('\n\n')}`;
}