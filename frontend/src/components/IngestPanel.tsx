import { useState, FormEvent } from 'react';
import { IngestRequest } from '../types';

interface IngestPanelProps {
  onIngest: (request: IngestRequest) => Promise<void>;
  isLoading: boolean;
}

export default function IngestPanel({ onIngest, isLoading }: IngestPanelProps) {
  const [type, setType] = useState<'note' | 'url'>('note');
  const [content, setContent] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [title, setTitle] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');

    if (type === 'note' && !content.trim()) {
      setError('Please enter your note text');
      return;
    }

    if (type === 'url') {
      if (!sourceUrl.trim()) {
        setError('Please enter a website URL');
        return;
      }
      if (!sourceUrl.startsWith('http://') && !sourceUrl.startsWith('https://')) {
        setError('URL must start with http:// or https://');
        return;
      }
    }

    try {
      await onIngest({
        type,
        content: type === 'note' ? content.trim() : sourceUrl.trim(),
        sourceUrl: type === 'url' ? sourceUrl.trim() : undefined,
        title: title.trim() || undefined,
      });

      setContent('');
      setSourceUrl('');
      setTitle('');
    } catch {
      // Handled by parent toast
    }
  };

  return (
    <form onSubmit={handleSubmit} className="form-group" style={{ gap: '0.875rem' }}>
      <div className="type-toggle-group">
        <button
          type="button"
          className={`type-toggle-btn note ${type === 'note' ? 'active' : ''}`}
          onClick={() => setType('note')}
        >
          <span>📝</span>
          <span>Plain Text Note</span>
        </button>
        <button
          type="button"
          className={`type-toggle-btn url ${type === 'url' ? 'active' : ''}`}
          onClick={() => setType('url')}
        >
          <span>🔗</span>
          <span>Web URL Fetch</span>
        </button>
      </div>

      <div className="form-group">
        <div className="label">
          <span>{type === 'note' ? 'Note Content' : 'Target URL'}</span>
          {type === 'note' && (
            <span className="label-hint">{content.length} chars</span>
          )}
        </div>
        
        {type === 'note' ? (
          <textarea
            className="textarea"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Paste raw notes, research insights, meeting takeaways, or documentation snippets..."
            disabled={isLoading}
            rows={4}
          />
        ) : (
          <input
            className="input"
            type="url"
            value={sourceUrl}
            onChange={(e) => setSourceUrl(e.target.value)}
            placeholder="https://en.wikipedia.org/wiki/Retrieval-augmented_generation"
            disabled={isLoading}
          />
        )}
      </div>

      <div className="form-group">
        <div className="label">
          <span>Title</span>
          <span className="label-hint">Optional</span>
        </div>
        <input
          className="input"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder={type === 'note' ? 'e.g. Distributed Consensus Notes' : 'Auto-extracted from HTML title if empty'}
          disabled={isLoading}
        />
      </div>

      {error && (
        <div style={{ 
          fontSize: '0.75rem', 
          color: 'var(--accent-rose)', 
          background: 'rgba(244, 63, 94, 0.1)', 
          padding: '0.5rem 0.75rem', 
          borderRadius: 'var(--radius-sm)',
          border: '1px solid rgba(244, 63, 94, 0.2)' 
        }}>
          {error}
        </div>
      )}

      <button
        type="submit"
        className="btn btn-primary"
        style={{ width: '100%' }}
        disabled={isLoading || (type === 'note' ? !content.trim() : !sourceUrl.trim())}
      >
        {isLoading ? (
          <>
            <span className="spinner" />
            <span>{type === 'note' ? 'Embedding & Chunking...' : 'Fetching & Ingesting...'}</span>
          </>
        ) : (
          <>
            <span>{type === 'note' ? '➕ Save Note' : '⚡ Ingest URL'}</span>
          </>
        )}
      </button>
    </form>
  );
}