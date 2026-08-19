import { useState, useCallback, useEffect } from 'react';
import { Item, IngestRequest, QueryResponse, HealthResponse } from './types';
import { api } from './api';
import IngestPanel from './components/IngestPanel';
import ItemList from './components/ItemList';
import QueryPanel from './components/QueryPanel';
import AnswerPanel from './components/AnswerPanel';
import Toast from './components/Toast';

const SAMPLE_DATA: IngestRequest[] = [
  {
    type: 'note',
    title: 'Retrieval-Augmented Generation (RAG) Architecture & Tradeoffs',
    content: `Retrieval-Augmented Generation (RAG) combines dense vector retrieval with large language models to provide accurate, grounded answers without model retraining.
Key Components:
1. Document Ingestion & Chunking: Text is split into fixed-size or sentence-aware chunks (e.g. 500 characters with 60-character sliding overlap). Overlap prevents losing context across sentence splits.
2. Embedding Generation: Each chunk is transformed into a dense vector embedding using models like text-embedding-3-small (1536 dimensions) or local sentence transformers (384 dimensions).
3. Vector Indexing & Search: Vectors are stored in databases such as SQLite (BLOBs), pgvector, or Pinecone. Top-K nearest neighbors are found via Cosine Similarity or Euclidean distance.
4. Prompt Augmentation & Grounding: The retrieved chunks are inserted into a structured system prompt, instructing the LLM to only answer based on provided facts and cite sources [1], [2].
Tradeoffs: Small chunk sizes increase precision for specific facts but may lose broad document context. Large chunks preserve context but introduce noise and consume higher LLM token budget.`,
  },
  {
    type: 'note',
    title: 'Vector Storage & Scaling Bottlenecks',
    content: `When scaling RAG pipelines from hundreds of documents to millions:
1. In-Memory / Full-Table Scan: Computing cosine similarity across all rows in SQLite/Memory scales linearly O(N * D), where N is number of chunks and D is embedding dimensions. This performs well up to ~50,000 chunks (<10ms).
2. Indexing at Scale: Beyond 100k chunks, Approximate Nearest Neighbor (ANN) indexing like HNSW (Hierarchical Navigable Small World) or IVF (Inverted File Index) is necessary to achieve logarithmic O(log N) search times.
3. Hybrid Search: Dense vector retrieval often struggles with exact keyword matches, serial numbers, or acronyms. Modern production systems combine BM25 sparse keyword search with dense vector search using Reciprocal Rank Fusion (RRF).
4. Chunk Re-ranking: Using cross-encoder rerankers (like Cohere Rerank or BGE-Reranker) on top of top-20 retrieved candidates significantly boosts answer accuracy before passing to the generator LLM.`,
  },
  {
    type: 'note',
    title: 'System Design & Production Best Practices',
    content: `Production RAG architectures require robust backend practices:
1. Asynchronous Ingestion: Web page scraping and embedding generation should run in asynchronous background workers (e.g. BullMQ, Celery, or Temporal) so HTTP ingestion endpoints respond immediately with job IDs.
2. Document Deduplication & Idempotency: Hashing content (SHA-256) avoids duplicate chunking and duplicate embedding API calls.
3. Observability & Tracing: Structured JSON logging and OpenTelemetry tracing track retrieval latency, embedding token usage, and LLM output tokens.
4. Security & Sanitization: Server-side URL fetching must enforce SSRF protection (preventing requests to internal 127.0.0.1, 169.254.169.254, or private subnets), content-length caps, and strict timeout abort signals.`,
  }
];

export default function App() {
  const [items, setItems] = useState<Item[]>([]);
  const [queryResponse, setQueryResponse] = useState<QueryResponse | null>(null);
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  const showToast = useCallback((message: string, type: 'success' | 'error' = 'success') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3500);
  }, []);

  const loadData = useCallback(async () => {
    try {
      const [itemsRes, healthRes] = await Promise.all([
        api.getItems(),
        api.healthCheck().catch(() => null),
      ]);
      setItems(itemsRes.items);
      if (healthRes) setHealth(healthRes);
    } catch (error) {
      showToast(`Failed to connect to backend: ${error instanceof Error ? error.message : 'Unknown error'}`, 'error');
    }
  }, [showToast]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleIngest = async (request: IngestRequest) => {
    setIsLoading(true);
    try {
      const item = await api.ingest(request);
      setItems(prev => [item, ...prev]);
      showToast(`Successfully ingested ${request.type === 'note' ? 'note' : 'URL content'}`);
      // Refresh health stats
      api.healthCheck().then(setHealth).catch(() => {});
    } catch (error) {
      showToast(`Ingestion failed: ${error instanceof Error ? error.message : 'Unknown error'}`, 'error');
      throw error;
    } finally {
      setIsLoading(false);
    }
  };

  const handleDeleteItem = async (id: string) => {
    try {
      await api.deleteItem(id);
      setItems(prev => prev.filter(item => item.id !== id));
      showToast('Item and vector embeddings deleted');
      api.healthCheck().then(setHealth).catch(() => {});
    } catch (error) {
      showToast(`Delete failed: ${error instanceof Error ? error.message : 'Unknown error'}`, 'error');
    }
  };

  const handleQuery = async (question: string, topK: number) => {
    setIsLoading(true);
    setQueryResponse(null);
    try {
      const response = await api.query({ question, topK });
      setQueryResponse(response);
    } catch (error) {
      showToast(`Query failed: ${error instanceof Error ? error.message : 'Unknown error'}`, 'error');
      throw error;
    } finally {
      setIsLoading(false);
    }
  };

  const handleSeedSampleData = async () => {
    setIsSeeding(true);
    try {
      for (const sample of SAMPLE_DATA) {
        await api.ingest(sample);
      }
      await loadData();
      showToast('Sample knowledge base loaded successfully!');
    } catch (error) {
      showToast(`Seeding failed: ${error instanceof Error ? error.message : 'Unknown error'}`, 'error');
    } finally {
      setIsSeeding(false);
    }
  };

  const totalChunks = items.reduce((acc, curr) => acc + (curr.chunkCount || 0), 0);

  return (
    <div className="app-container">
      {/* Top Navbar */}
      <header className="app-header">
        <div className="header-inner">
          <div className="brand-section">
            <div className="brand-logo">🧠</div>
            <div>
              <div className="brand-title">AI Knowledge Inbox</div>
              <div className="brand-subtitle">Semantic Ingestion & RAG Question-Answering</div>
            </div>
          </div>

          <div className="header-status-bar">
            {health && (
              <span className="status-badge" title={`Active Embedding & Chat Provider`}>
                <span className={`status-dot ${health.provider === 'local' ? 'local' : ''}`} />
                <span>Provider: {health.provider === 'openai' ? 'OpenAI Live' : 'Local Fallback'}</span>
              </span>
            )}

            <span className="status-badge" style={{ fontFamily: 'var(--font-mono)' }}>
              <span>{items.length} items ({totalChunks} chunks)</span>
            </span>

            {items.length === 0 && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={handleSeedSampleData}
                disabled={isSeeding || isLoading}
                style={{ borderColor: 'rgba(99, 102, 241, 0.4)' }}
              >
                {isSeeding ? 'Loading Sample Data...' : '⚡ Load Demo Data'}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Grid Layout */}
      <main className="main-layout">
        {/* Left Column: Ingest & Saved Items */}
        <aside style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <section className="panel">
            <div className="panel-header">
              <span className="panel-title">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M12 5v14M5 12h14" />
                </svg>
                Ingest Content
              </span>
            </div>
            <IngestPanel onIngest={handleIngest} isLoading={isLoading} />
          </section>

          <section className="panel">
            <div className="panel-header">
              <span className="panel-title">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                  <line x1="3" y1="9" x2="21" y2="9" />
                  <line x1="9" y1="21" x2="9" y2="9" />
                </svg>
                Knowledge Base ({items.length})
              </span>
              {items.length > 0 && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={handleSeedSampleData}
                  disabled={isSeeding || isLoading}
                  title="Add more sample data"
                  style={{ fontSize: '0.6875rem' }}
                >
                  + Sample
                </button>
              )}
            </div>
            <ItemList
              items={items}
              onDelete={handleDeleteItem}
              isLoading={isLoading}
            />
          </section>
        </aside>

        {/* Right Column: Query & RAG Answers */}
        <section style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
          <div className="panel">
            <div className="panel-header">
              <span className="panel-title">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
                Ask Knowledge Base
              </span>
            </div>
            <QueryPanel
              onQuery={handleQuery}
              isLoading={isLoading}
              hasItems={items.length > 0}
            />
          </div>

          <div className="panel" style={{ flex: 1 }}>
            <div className="panel-header">
              <span className="panel-title">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                </svg>
                RAG Response & Citations
              </span>
            </div>
            <AnswerPanel response={queryResponse} />
          </div>
        </section>
      </main>

      {toast && <Toast message={toast.message} type={toast.type} onClose={() => setToast(null)} />}
    </div>
  );
}