import { useState, FormEvent, KeyboardEvent } from 'react';

interface QueryPanelProps {
  onQuery: (question: string, topK: number) => Promise<void>;
  isLoading: boolean;
  hasItems: boolean;
}

const SAMPLE_QUESTIONS = [
  'What are the key concepts mentioned across my notes?',
  'Explain the main architecture and tradeoffs.',
  'How does retrieval-augmented generation work?',
  'Summarize the core takeaways from the saved content.',
];

export default function QueryPanel({ onQuery, isLoading, hasItems }: QueryPanelProps) {
  const [question, setQuestion] = useState('');
  const [topK, setTopK] = useState(5);
  const [error, setError] = useState('');

  const handleSubmit = async (e?: FormEvent) => {
    if (e) e.preventDefault();
    setError('');

    if (!question.trim()) {
      setError('Please type a question');
      return;
    }

    try {
      await onQuery(question.trim(), topK);
    } catch {
      // Handled by parent toast
    }
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
      handleSubmit();
    }
  };

  const handleSelectSample = (sample: string) => {
    setQuestion(sample);
  };

  return (
    <form onSubmit={handleSubmit} className="query-box">
      <div className="form-group">
        <div className="label">
          <span>Semantic Question</span>
          <span className="label-hint">Press Ctrl+Enter to Ask</span>
        </div>
        <textarea
          className="textarea"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask anything about your saved notes or ingested URLs (e.g. 'What are the main tradeoffs of vector indexing?')..."
          rows={3}
          disabled={isLoading}
        />
      </div>

      <div className="query-controls">
        <div className="slider-group">
          <span>Top-K Chunks:</span>
          <input
            className="slider-input"
            type="range"
            min="1"
            max="10"
            value={topK}
            onChange={(e) => setTopK(parseInt(e.target.value, 10))}
            disabled={isLoading}
          />
          <span style={{ 
            fontWeight: 700, 
            color: 'var(--accent-primary)', 
            fontFamily: 'var(--font-mono)',
            minWidth: '16px' 
          }}>
            {topK}
          </span>
        </div>

        <button
          type="submit"
          className="btn btn-primary"
          disabled={isLoading || !question.trim()}
          style={{ minWidth: '130px' }}
        >
          {isLoading ? (
            <>
              <span className="spinner" />
              <span>Synthesizing...</span>
            </>
          ) : (
            <>
              <span>✨ Ask Knowledge</span>
            </>
          )}
        </button>
      </div>

      {error && (
        <div style={{ 
          fontSize: '0.75rem', 
          color: 'var(--accent-rose)', 
          background: 'rgba(244, 63, 94, 0.1)', 
          padding: '0.5rem 0.75rem', 
          borderRadius: 'var(--radius-sm)' 
        }}>
          {error}
        </div>
      )}

      {hasItems && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.375rem', marginTop: '0.25rem' }}>
          <span style={{ fontSize: '0.6875rem', color: 'var(--text-muted)', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
            Quick Prompts
          </span>
          <div className="suggestion-chips">
            {SAMPLE_QUESTIONS.map((q, idx) => (
              <button
                key={idx}
                type="button"
                className="chip"
                onClick={() => handleSelectSample(q)}
                disabled={isLoading}
              >
                {q}
              </button>
            ))}
          </div>
        </div>
      )}
    </form>
  );
}