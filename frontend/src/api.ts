import { IngestRequest, IngestResponse, Item, ItemListResponse, QueryRequest, QueryResponse, HealthResponse } from './types';

const API_BASE = '/api';

async function handleResponse<T>(response: Response): Promise<T> {
  if (!response.ok) {
    const error = await response.json().catch(() => ({ message: 'Request failed' }));
    const msg = error.details 
      ? Object.entries(error.details).map(([k, v]) => `${k}: ${(v as string[]).join(', ')}`).join('; ')
      : (error.message || `HTTP ${response.status}`);
    throw new Error(msg);
  }
  return response.json();
}

export const api = {
  async ingest(request: IngestRequest): Promise<IngestResponse> {
    const response = await fetch(`${API_BASE}/ingest`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    });
    return handleResponse<IngestResponse>(response);
  },

  async getItems(): Promise<ItemListResponse> {
    const response = await fetch(`${API_BASE}/items`);
    return handleResponse<ItemListResponse>(response);
  },

  async getItem(id: string): Promise<Item> {
    const response = await fetch(`${API_BASE}/items/${id}`);
    return handleResponse<Item>(response);
  },

  async deleteItem(id: string): Promise<void> {
    const response = await fetch(`${API_BASE}/items/${id}`, {
      method: 'DELETE',
    });
    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: 'Delete failed' }));
      throw new Error(error.message || `HTTP ${response.status}`);
    }
  },

  async query(request: QueryRequest): Promise<QueryResponse> {
    const response = await fetch(`${API_BASE}/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    });
    return handleResponse<QueryResponse>(response);
  },

  async healthCheck(): Promise<HealthResponse> {
    const response = await fetch(`${API_BASE}/health`);
    return handleResponse<HealthResponse>(response);
  },
};