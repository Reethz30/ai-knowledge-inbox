import { useState, MouseEvent } from 'react';
import { Item } from '../types';

interface ItemListProps {
  items: Item[];
  onDelete: (id: string) => Promise<void>;
  isLoading: boolean;
}

function formatDate(timestamp: number): string {
  const date = new Date(timestamp);
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export default function ItemList({ items, onDelete, isLoading }: ItemListProps) {
  const [searchTerm, setSearchTerm] = useState('');
  const [filterType, setFilterType] = useState<'all' | 'note' | 'url'>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const filteredItems = items.filter(item => {
    if (filterType !== 'all' && item.type !== filterType) return false;
    if (!searchTerm.trim()) return true;
    const q = searchTerm.toLowerCase();
    return (
      (item.title && item.title.toLowerCase().includes(q)) ||
      item.content.toLowerCase().includes(q) ||
      (item.sourceUrl && item.sourceUrl.toLowerCase().includes(q))
    );
  });

  const handleDelete = async (id: string, e: MouseEvent) => {
    e.stopPropagation();
    if (window.confirm('Are you sure you want to delete this item and its vector embeddings?')) {
      setDeletingId(id);
      try {
        await onDelete(id);
      } finally {
        setDeletingId(null);
      }
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.875rem' }}>
      {items.length > 0 && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
          <input
            className="input"
            style={{ padding: '0.45rem 0.75rem', fontSize: '0.8125rem' }}
            type="text"
            placeholder="Filter saved items..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          <div style={{ display: 'flex', gap: '0.35rem' }}>
            <button
              type="button"
              className={`btn btn-sm ${filterType === 'all' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setFilterType('all')}
              style={{ padding: '0.2rem 0.6rem' }}
            >
              All ({items.length})
            </button>
            <button
              type="button"
              className={`btn btn-sm ${filterType === 'note' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setFilterType('note')}
              style={{ padding: '0.2rem 0.6rem' }}
            >
              Notes ({items.filter(i => i.type === 'note').length})
            </button>
            <button
              type="button"
              className={`btn btn-sm ${filterType === 'url' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setFilterType('url')}
              style={{ padding: '0.2rem 0.6rem' }}
            >
              URLs ({items.filter(i => i.type === 'url').length})
            </button>
          </div>
        </div>
      )}

      {items.length === 0 ? (
        <div className="empty-state">
          <div className="empty-icon">📭</div>
          <div style={{ fontWeight: 600, color: 'var(--text-secondary)' }}>Inbox is empty</div>
          <div style={{ fontSize: '0.75rem', marginTop: '0.25rem' }}>
            Add a note or enter a URL above to start building your semantic knowledge base.
          </div>
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="empty-state" style={{ padding: '1.5rem' }}>
          <div style={{ fontSize: '0.8125rem' }}>No items match your filter.</div>
        </div>
      ) : (
        <div className="items-container">
          {filteredItems.map(item => {
            const isExpanded = expandedId === item.id;
            return (
              <div 
                key={item.id} 
                className="item-card"
                onClick={() => setExpandedId(isExpanded ? null : item.id)}
                style={{ cursor: 'pointer' }}
              >
                <div className="item-header">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                    <span className={`type-tag ${item.type}`}>
                      {item.type === 'note' ? '📝 Note' : '🔗 URL'}
                    </span>
                    {typeof item.chunkCount === 'number' && (
                      <span style={{ 
                        fontSize: '0.6875rem', 
                        color: 'var(--accent-cyan)', 
                        background: 'rgba(6, 182, 212, 0.1)', 
                        padding: '0.1rem 0.4rem', 
                        borderRadius: 'var(--radius-sm)',
                        fontFamily: 'var(--font-mono)' 
                      }}>
                        {item.chunkCount} chunk{item.chunkCount !== 1 ? 's' : ''}
                      </span>
                    )}
                  </div>
                  <button
                    className="icon-btn danger"
                    onClick={(e) => handleDelete(item.id, e)}
                    disabled={isLoading || deletingId === item.id}
                    title="Delete item"
                    style={{ width: '26px', height: '26px' }}
                  >
                    {deletingId === item.id ? (
                      <span className="spinner" style={{ width: '12px', height: '12px' }} />
                    ) : (
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <polyline points="3 6 5 6 21 6" />
                        <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
                      </svg>
                    )}
                  </button>
                </div>

                <div className="item-title">
                  {item.title || (item.type === 'note' ? 'Untitled Note' : 'Untitled URL')}
                </div>

                {item.sourceUrl && (
                  <a
                    href={item.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => e.stopPropagation()}
                    style={{ 
                      fontSize: '0.75rem', 
                      color: 'var(--accent-cyan)', 
                      textDecoration: 'none',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      display: 'block' 
                    }}
                  >
                    ↗ {item.sourceUrl}
                  </a>
                )}

                <div className={isExpanded ? '' : 'item-snippet'} style={{ 
                  fontSize: '0.8125rem', 
                  color: isExpanded ? 'var(--text-primary)' : 'var(--text-secondary)',
                  whiteSpace: isExpanded ? 'pre-wrap' : 'normal',
                  lineHeight: '1.5'
                }}>
                  {item.content}
                </div>

                <div className="item-footer">
                  <span>{formatDate(item.createdAt)}</span>
                  <span>{isExpanded ? 'Click to collapse' : 'Click to read full'}</span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}