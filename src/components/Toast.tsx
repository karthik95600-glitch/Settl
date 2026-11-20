import { useEffect } from "react";

export interface ToastMsg { text: string; undo?: () => void }

/** A short confirmation with an optional Undo, shown at the bottom of the screen. */
export function Toast({ msg, onClose }: { msg: ToastMsg | null; onClose: () => void }) {
  useEffect(() => {
    if (!msg) return;
    const t = setTimeout(onClose, 5000);
    return () => clearTimeout(t);
  }, [msg, onClose]);
  if (!msg) return null;
  return (
    <div className="toast" role="status">
      <span>{msg.text}</span>
      {msg.undo && <button className="btn ghost sm" type="button" onClick={() => { msg.undo?.(); onClose(); }}>Undo</button>}
    </div>
  );
}
