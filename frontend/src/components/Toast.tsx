

interface ToastProps {
  message: string;
  type?: 'success' | 'error';
  onClose?: () => void;
}

export default function Toast({ message, type = 'success', onClose }: ToastProps) {
  return (
    <div className="toast-container">
      <div className={`toast ${type}`} onClick={onClose} style={{ cursor: 'pointer' }}>
        <span>{type === 'success' ? '✓' : '⚠️'}</span>
        <span>{message}</span>
      </div>
    </div>
  );
}