import React from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { useApp } from '../context/AppContext';

export const ToastBar: React.FC = () => {
  const { toast, dismissToast } = useApp();

  if (!toast) return null;

  const Icon =
    toast.variant === 'warning' || toast.variant === 'error'
      ? AlertTriangle
      : toast.variant === 'success'
      ? CheckCircle2
      : Info;

  return (
    <div className="toast-banner" role="status">
      <Icon
        size={17}
        color={
          toast.variant === 'error'
            ? '#f87171'
            : toast.variant === 'warning'
            ? '#fbbf24'
            : toast.variant === 'success'
            ? '#34d399'
            : '#e4e4e7'
        }
        style={{ flexShrink: 0 }}
      />
      <div className="toast-text-wrap">
        <div className="toast-msg">{toast.message}</div>
        {toast.subMessage && <div className="toast-sub">{toast.subMessage}</div>}
      </div>
      {toast.actionLabel && toast.onAction && (
        <button
          className="toast-action-btn"
          onClick={() => {
            toast.onAction?.();
            dismissToast();
          }}
        >
          {toast.actionLabel}
        </button>
      )}
      <button
        className="icon-btn"
        style={{ width: 24, height: 24, color: 'rgba(255,255,255,0.6)' }}
        onClick={dismissToast}
        aria-label="Hinweis schließen"
      >
        <X size={14} />
      </button>
    </div>
  );
};
