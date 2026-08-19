# 🧠 AI Knowledge Inbox — Minimal Production RAG System

A production-grade, minimalist web application for ingesting plain text notes and web URLs, chunking and indexing content into SQLite vector storage, performing semantic similarity search, and generating cited, grounded answers via Retrieval-Augmented Generation (RAG).

Built with **Node.js + Express (TypeScript)** on the backend and **React + Vite** on the frontend.

---

## 🚀 Quick Start

### 1. Prerequisites
- **Node.js**: v20+ or v24+
- **NPM**: v9+

### 2. Environment Setup
Create or edit `backend/.env` (a template is pre-created):
```env
PORT=3001
NODE_ENV=development

# Optional: Add your OpenAI API Key for live GPT-4o-mini & OpenAI embeddings
# If left empty, the application automatically uses the built-in local semantic vectorizer & extractor!
OPENAI_API_KEY=
OPENAI_EMBEDDING_MODEL=text-embedding-3-small
OPENAI_CHAT_MODEL=gpt-4o-mini

# Chunking Strategy
CHUNK_SIZE=500
CHUNK_OVERLAP=60

# Retrieval Defaults
TOP_K=5
```

### 3. Install & Run
```bash
# Install workspace dependencies
npm install

# Start both backend and frontend concurrently
npm run dev
```

- **Frontend**: [http://localhost:5173](http://localhost:5173)
- **Backend API**: [http://localhost:3001/api](http://localhost:3001/api)

---

## 📐 Architecture & System Design

```
                     ┌──────────────────────────────────────────────┐
                     │               React + Vite UI                │
                     │  (Ingest Panel, Item List, Interactive RAG) │
                     └──────────────────────┬───────────────────────┘
                                            │ HTTP / JSON
                                            ▼
                     ┌──────────────────────────────────────────────┐
                     │           Express Backend (TypeScript)       │
                     │  • /api/ingest  • /api/items  • /api/query   │
                     └──────┬───────────────┬───────────────────────┘
                            │               │
            ┌───────────────▼──────┐ ┌──────▼───────────────────────┐
            │   Ingestion Engine   │ │     RAG Retrieval Engine     │
            │ • URL Scraper (SSRF) │ │ • Cosine Similarity Scan     │
            │ • Sentence Chunker   │ │ • Grounded Prompt Builder    │
            │ • Vectorizer         │ │ • Citation Formatter [1], [2]│
            └───────────────┬──────┘ └──────┬───────────────────────┘
                            │               │
                            ▼               ▼
                     ┌──────────────────────────────────────────────┐
                     │           SQLite Storage (node:sqlite)       │
                     │  • items table (raw content, metadata)       │
                     │  • chunks table (embeddings BLOB, index)     │
                     └──────────────────────────────────────────────┘
```

---

## 🎯 Technical Deep Dive & Tradeoff Rationale

### 1. Chunking Strategy Rationale
- **Chosen Approach**: Multi-tier recursive sliding window with paragraph, sentence, and word boundary respect.
- **Size & Overlap**: 500-character target window with 60-character sliding overlap.
- **Why this matters**:
  - *Fixed-character chunking* splits words and breaks sentence semantics in half, degrading embedding quality.
  - *Paragraph-only chunking* produces wildly variable chunk lengths; huge paragraphs blow up the LLM context window while tiny one-liners lack context.
  - *Sentence-boundary sliding chunking* guarantees each chunk contains complete semantic thoughts while the overlap preserves continuity across chunk boundaries (e.g., pronouns resolving to antecedents in the previous sentence).

### 2. Vector Store Choice
- **Chosen Approach**: Persistent SQLite using native `node:sqlite` (or `better-sqlite3`), storing embeddings as serialized `Float32Array` BLOBs and running in-process cosine similarity scans.
- **Tradeoffs Considered**:
  - *In-Memory Array*: Fast to prototype, but data is lost on every server restart and consumes excessive heap memory.
  - *Pinecone / Qdrant / Weaviate*: High operational overhead, external network hop per query, vendor lock-in, and unnecessary infrastructure for minimal single-tenant deployments.
  - *SQLite BLOB + WAL Mode*: Zero external infrastructure, ACID persistence, fast binary serialization, zero-copy `Buffer`/`Uint8Array` deserialization, and instant sub-millisecond similarity scans for thousands of vectors.

### 3. What Breaks at Scale (100k+ Documents / 10M Chunks)
1. **Linear Full-Table Scans $O(N \cdot D)$**:
   - Scanning and computing cosine similarity against millions of chunks sequentially in Node.js event loop blocks the server.
   - *Fix*: Transition to Approximate Nearest Neighbor (ANN) vector indexes with **HNSW** (Hierarchical Navigable Small World) or **IVFFlat** in **pgvector**, **Qdrant**, or **Milvus**, achieving logarithmic $O(\log N)$ retrieval times.
2. **Synchronous Ingestion Bottleneck**:
   - Fetching URLs and calling external embedding APIs in the HTTP request thread leads to request timeouts and connection pool exhaustion under high concurrency.
   - *Fix*: Introduce an asynchronous job queue (**BullMQ / Redis** or **Temporal**) returning an immediate `202 Accepted` with a job ID, offloading scraping and embedding to background worker pools.
3. **Keyword & Exact Match Blindspots**:
   - Pure dense vector search can fail to match exact SKUs, UUIDs, function names, or domain acronyms.
   - *Fix*: Implement **Hybrid Search** combining dense vector retrieval with **BM25 Sparse Search** using **Reciprocal Rank Fusion (RRF)**.

### 4. Production Improvements Roadmap
- **Re-ranking**: Add a cross-encoder reranker (e.g. Cohere Rerank or BGE-Reranker-large) to score the top-20 retrieved candidates before feeding the top-5 into the generator LLM.
- **SSRF Hardening**: Restrict URL scraping by resolving DNS records and blocking private IP ranges (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.169.254`, `localhost`).
- **Observability**: Add OpenTelemetry tracing and Prometheus metrics to monitor token usage, vector similarity score distributions, and retrieval latencies.

---

## 📡 REST API Reference

| Method | Endpoint | Description | Request Body / Query | Status Codes |
|---|---|---|---|---|
| `POST` | `/api/ingest` | Ingest a plain text note or web URL | `{ "type": "note" \| "url", "content": string, "sourceUrl"?: string, "title"?: string }` | `201`, `400`, `500` |
| `GET` | `/api/items` | List all saved items with chunk counts | — | `200` |
| `GET` | `/api/items/:id` | Get a specific saved item | — | `200`, `404` |
| `DELETE` | `/api/items/:id` | Delete an item and cascade delete its vector chunks | — | `204`, `404` |
| `POST` | `/api/query` | Query RAG pipeline for answers + citations | `{ "question": string, "topK"?: number }` | `200`, `400` |
| `GET` | `/api/health` | Diagnostics, provider status, item/chunk counts | — | `200` |
| `GET` | `/api/stats` | Database item and chunk statistics | — | `200` |

---

## 🧪 Verification & Testing Guide

### Automated Verification
```bash
# Verify TypeScript types and build frontend bundle
npm run build
```

### Manual Verification Flow
1. Open the UI at `http://localhost:5173`.
2. Click **"⚡ Load Demo Data"** to automatically seed realistic multi-paragraph knowledge notes into SQLite.
3. Ingest a live URL (e.g., `https://en.wikipedia.org/wiki/Retrieval-augmented_generation`).
4. Type a question (e.g. *"What are the tradeoffs of chunk sizes in RAG?"*).
5. Inspect the generated answer with interactive citation pills `[1]`, `[2]`.
6. Click any citation badge to verify smooth-scrolling and glowing highlights on the referenced source snippet.
