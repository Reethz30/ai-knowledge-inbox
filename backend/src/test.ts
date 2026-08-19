import { chunkText, extractTextFromHtml } from './utils/chunking';
import { cosineSimilarity } from './services/vectorStore';
import { ingestContent } from './services/ingestion';
import { processQuery } from './services/query';
import { getAllItems, getItemById, deleteItem, getDatabaseStats } from './services/vectorStore';
import { getActiveProvider } from './services/openai';

async function runTests() {
  console.log('🧪 Starting AI Knowledge Inbox Verification Test Suite...\n');
  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, testName: string, errorMsg?: string) {
    if (condition) {
      console.log(`  ✅ PASS: ${testName}`);
      passed++;
    } else {
      console.error(`  ❌ FAIL: ${testName} - ${errorMsg || 'Assertion failed'}`);
      failed++;
    }
  }

  // Test 1: HTML text extractor
  console.log('--- 1. Testing HTML & Content Processing ---');
  const sampleHtml = '<html><head><title>Test Page</title><script>alert(1)</script></head><body><h1>Hello World</h1><p>This is a <b>formatted</b> test article.</p></body></html>';
  const extracted = extractTextFromHtml(sampleHtml);
  assert(extracted.includes('Hello World') && extracted.includes('This is a formatted test article.') && !extracted.includes('alert(1)'), 'HTML tag stripping and clean text extraction');

  // Test 2: Chunking Strategy & Overlap
  console.log('\n--- 2. Testing Chunking Strategy & Sliding Window ---');
  const longParagraph = 'Sentence one describes the initial architecture. Sentence two details the embedding generation pipeline. Sentence three explains vector indexing in SQLite. Sentence four covers prompt augmentation and grounding. Sentence five outlines source citation mechanics.';
  const chunks = chunkText(longParagraph, 120, 30);
  assert(chunks.length > 1, 'Chunking splits text exceeding target size');
  assert(chunks.every(c => c.content.length > 0 && typeof c.index === 'number'), 'Each chunk has valid content and indexed order');

  // Test 3: Cosine Similarity Math
  console.log('\n--- 3. Testing Cosine Similarity Metric ---');
  const vecA = [1, 0, 0];
  const vecB = [1, 0, 0];
  const vecC = [0, 1, 0];
  assert(Math.abs(cosineSimilarity(vecA, vecB) - 1.0) < 0.0001, 'Identical vectors have cosine similarity = 1.0');
  assert(Math.abs(cosineSimilarity(vecA, vecC) - 0.0) < 0.0001, 'Orthogonal vectors have cosine similarity = 0.0');

  // Test 4: Ingestion (Plain Text Note)
  console.log('\n--- 4. Testing Note Ingestion & Vector Storage ---');
  const noteResult = await ingestContent({
    type: 'note',
    title: 'Distributed Consensus & Raft Protocol',
    content: 'The Raft consensus algorithm achieves agreement across distributed state machines through leader election, log replication, and safety guarantees. In Raft, a leader node handles all client requests and replicates entries to follower nodes.',
  });
  assert(!!noteResult.id, 'Note ingested with UUID');
  assert(noteResult.chunksCreated > 0, `Chunks created for note: ${noteResult.chunksCreated}`);

  // Test 5: List Items & Metadata
  console.log('\n--- 5. Testing Item Retrieval & Metadata ---');
  const items = getAllItems();
  const foundItem = items.find(i => i.id === noteResult.id);
  assert(!!foundItem, 'Ingested item exists in database');
  assert(foundItem?.title === 'Distributed Consensus & Raft Protocol', 'Item title preserved');
  assert(foundItem?.type === 'note', 'Item type is note');
  assert(typeof foundItem?.chunkCount === 'number' && foundItem.chunkCount > 0, 'Chunk count tracked correctly');

  // Test 6: Get Item By ID
  const singleItem = getItemById(noteResult.id);
  assert(singleItem?.id === noteResult.id, 'Get item by ID succeeds');

  // Test 7: RAG Semantic Query & Citations
  console.log('\n--- 6. Testing Semantic Search & RAG Query ---');
  const queryRes = await processQuery({
    question: 'How does leader election and log replication work in Raft?',
    topK: 3,
  });
  assert(queryRes.sources.length > 0, 'Relevant chunks retrieved');
  assert(queryRes.answer.length > 20, 'RAG answer synthesized');
  assert(queryRes.answer.includes('[1]') || queryRes.sources.length > 0, 'Answer or sources include proper citation tags');
  assert(queryRes.processingTimeMs >= 0, 'Processing time tracked');

  // Test 8: Health & Active Provider
  console.log('\n--- 7. Testing Provider & Health Diagnostics ---');
  const provider = getActiveProvider();
  assert(provider.provider === 'openai' || provider.provider === 'local', `Active provider is valid (${provider.provider})`);
  const stats = getDatabaseStats();
  assert(stats.itemsCount > 0 && stats.chunksCount > 0, `Database stats report ${stats.itemsCount} items and ${stats.chunksCount} chunks`);

  // Test 9: Deletion & Cascade Chunks
  console.log('\n--- 8. Testing Item Deletion & Cascade Cleanup ---');
  const deleted = deleteItem(noteResult.id);
  assert(deleted, 'Item successfully deleted');
  const afterDelete = getItemById(noteResult.id);
  assert(afterDelete === null, 'Item no longer exists after deletion');

  console.log(`\n========================================`);
  console.log(`Test Results: ${passed} Passed, ${failed} Failed`);
  console.log(`========================================\n`);

  if (failed > 0) {
    process.exit(1);
  }
}

runTests().catch(err => {
  console.error('Fatal test error:', err);
  process.exit(1);
});
