import { useNav } from '../store/NavContext';
import { Icon } from './Icons';

export function Toast() {
  const { toast } = useNav();
  if (!toast) return null;
  return (
    <div className={`toast ${toast.tone}`} role="status">
      <Icon name={toast.tone === 'error' ? 'close' : 'check'} style={{ width: 14, height: 14 }} />
      {toast.message}
    </div>
  );
}
