const PAYMENT = {
  paid: { label: 'Paid', className: 'bg-emerald-100 text-emerald-900' },
  pending: { label: 'to pay', className: 'bg-amber-100 text-amber-950' },
};

function Tag({ className, children }) {
  return <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${className}`}>{children}</span>;
}

/** One patient, drawn like the paper token a clinic hands out: number stub, tear line, details. */
export default function TokenSlip({ token, tone = 'plain', isYou = false, children }) {
  const payment = PAYMENT[token.paymentStatus];
  const tones = {
    plain: { card: 'border-line bg-white', stub: 'text-ink' },
    current: { card: 'border-teal-700 bg-teal-50', stub: 'text-teal-800' },
    held: { card: 'border-amber-300 bg-amber-50', stub: 'text-amber-900' },
  }[tone];

  return (
    <article
      aria-label={`Token ${token.tokenNumber}, ${token.patientName}`}
      className={`flex rounded-xl border ${tones.card}`}
    >
      <div className={`flex w-16 shrink-0 items-center justify-center border-r-2 border-dashed border-line text-2xl font-bold tabular-nums ${tones.stub}`}>
        {token.tokenNumber}
      </div>
      <div className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-4 gap-y-2 px-4 py-3">
        <div className="min-w-0">
          <p className="break-words font-semibold">{token.patientName}</p>
          <p className="text-sm text-muted">{token.patientPhone ?? 'No phone number'}</p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {isYou && <Tag className="bg-teal-700 text-white">You</Tag>}
            <Tag className="bg-slate-100 text-slate-800">{token.source === 'walk-in' ? 'Walk-in' : 'WhatsApp'}</Tag>
            {payment && (
              <Tag className={payment.className}>
                {token.paymentStatus === 'pending' ? `₹${token.amount} ${payment.label}` : payment.label}
              </Tag>
            )}
            {token.status === 'held' && <Tag className="bg-amber-200 text-amber-950">On hold</Tag>}
          </div>
        </div>
        {children}
      </div>
    </article>
  );
}
