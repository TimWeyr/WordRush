import { useRef, useState } from 'react';
import { Toast, type ToastType } from './Toast';

type Notice = { id: number; message: string; type: ToastType };

// Scoped feedback leaves with its screen and replaces the previous selection.
export function useLocalToast() {
  const [notice, setNotice] = useState<Notice | null>(null);
  const sequence = useRef(0);
  const show = (message: string, type: ToastType = 'info') =>
    setNotice({ id: ++sequence.current, message, type });
  const clear = () => setNotice(null);
  const toast = notice && (
    <div className="toast-stack toast-local">
      <Toast key={notice.id} message={notice.message} type={notice.type} onClose={clear} />
    </div>
  );
  return { show, toast, clear };
}
