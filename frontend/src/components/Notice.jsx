const TONES = {
  error: 'border-red-300 bg-red-50 text-red-900',
  info: 'border-amber-300 bg-amber-50 text-amber-950',
};

export default function Notice({ tone = 'info', action, children }) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${TONES[tone]}`}
    >
      <p>{children}</p>
      {action}
    </div>
  );
}
