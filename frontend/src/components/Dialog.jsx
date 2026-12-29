import { useEffect, useId, useRef } from 'react';

/** A modal on the native <dialog>, which traps focus and closes on Escape by itself. */
export default function Dialog({ title, onClose, children }) {
  const ref = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      className="w-[calc(100%-2rem)] max-w-sm rounded-2xl p-6 text-ink shadow-xl"
    >
      <h2 id={titleId} className="text-lg font-bold">{title}</h2>
      {children}
    </dialog>
  );
}
