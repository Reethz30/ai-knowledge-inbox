import { useState, MouseEvent } from 'react';
import { QueryResponse } from '../types';

interface AnswerPanelProps {
  response: QueryResponse | null;
}

export default function AnswerPanel({ response }: AnswerPanelProps) {
  const [copied, setCopied] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number | null>(null);

  const handleCopy = () => {
    if (!response) return;
    navigator.clipboard.writeText(response.answer);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCitationClick = (sourceIndex: number, e: MouseEvent) => {
    e.preventDefault();
    setHighlightedIndex(sourceIndex);
    const element = document.getElementById(`source-chunk-${sourceIndex}`);
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    setTimeout(() => {
      setHighlightedIndex(null);
    }, 2500);
  };

  const renderFormattedAnswer = (text: string) => {
    // Regex splits by citation markers like [1], [2], [1, 2]
    const parts = text.split(/(\[\d+(?:,\s*\d+)*\])/g);

    return parts.map((part, i) => {
      const match = part.match(/^\[(.*?)\]$/);
      if (match) {
        const numbers = match[1].split(',').map(n => parseInt(n.trim(), 10)).filter(n => !isNaN(n));
        return (
          <span key={i} style={{ display: 'inline-flex', gap: '0.15rem' }}>
            {numbers.map((num) => (
              <a
                key={num}
                href={`#source-chunk-${num - 1}`}
                className="citation-link"
                onClick={(e) => handleCitationClick(num - 1, e)}
                title={`Jump to Source [${num}]`}
              >
                [{num}]
              </a>
            ))}
          </span>
        );
      }
      return <span key={i}>{part}</span>;
    });
  };

  if (!response) {
    return (
      <div className="empty-state" style={{ minHeight: '260px' }}>
        <div className="empty-icon">💡</div>
        <div style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>No query executed yet</div>
        <div style={{ fontSize: '0.75rem', marginTop: '0.25rem', maxWidth: '360px' }}>
          Type a question above to retrieve semantic chunks and generate an answer grounded in your saved knowledge.
        </div>
      </div>
    );
  }

  return (
    <div className="answer-box">
      <div className="answer-card">
        <div className="answer-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
            <span style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--text-primary)' }}>
              AI Grounded Answer
            </span>
            <span className="status-badge" style={{ fontSize: '0.6875rem' }}>
              <span className={`status-dot ${response.provider === 'local' ? 'local' : ''}`} />
              <span>{response.model}</span>
            </span>
            <span style={{ fontSize: '0.6875rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
              ⚡ {response.processingTimeMs}ms
            </span>
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleCopy}
            title="Copy answer text"
          >
            {copied ? '✓ Copied' : '📋 Copy'}
          </button>
        </div>

        <div className="answer-body">
          {renderFormattedAnswer(response.answer)}
        </div>
      </div>

      {response.sources.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Retrieved Sources ({response.sources.length})
            </span>
            <span style={{ fontSize: '0.6875rem', color: 'var(--text-muted)' }}>
              Click any source or citation to inspect
            </span>
          </div>

          <div className="sources-container">
            {response.sources.map((source, index) => {
              const isTargeted = highlightedIndex === index;
              const matchPercent = Math.round(source.similarity * 100);

              return (
                <div
                  key={source.id || index}
                  id={`source-chunk-${index}`}
                  className={`source-card ${isTargeted ? 'highlighted' : ''}`}
                >
                  <div className="source-card-header">
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <span className="source-id-badge">[{index + 1}]</span>
                      <span className={`type-tag ${source.itemType}`}>
                        {source.itemType === 'note' ? '📝 Note' : '🔗 URL'}
                      </span>
                      <span style={{ fontWeight: 600, fontSize: '0.8125rem', color: 'var(--text-primary)' }}>
                        {source.itemTitle || (source.itemType === 'note' ? 'Saved Note' : 'Ingested Page')}
                      </span>
                    </div>

                    <span className="score-badge">
                      {matchPercent}% match
                    </span>
                  </div>

                  <div className="source-content-text">
                    {source.content}
                  </div>

                  {source.sourceUrl && (
                    <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                      <a
                        href={source.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ 
                          fontSize: '0.75rem', 
                          color: 'var(--accent-cyan)', 
                          textDecoration: 'none' 
                        }}
                      >
                        ↗ Open Original Source
                      </a>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}