const STATES = {
  live: { label: 'Live', dot: 'bg-green-500' },
  connecting: { label: 'Connecting', dot: 'bg-slate-400' },
  reconnecting: { label: 'Reconnecting', dot: 'bg-amber-500 animate-pulse' },
};

export default function LiveBadge({ status }) {
  const { label, dot } = STATES[status];
  return (
    <span role="status" className="inline-flex items-center gap-1.5 text-xs text-slate-600">
      <span aria-hidden="true" className={`h-2 w-2 rounded-full ${dot}`} />
      {label}
    </span>
  );
}
