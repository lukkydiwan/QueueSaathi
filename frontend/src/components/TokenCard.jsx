const PAYMENT_BADGE = {
  paid: { label: '✓ Paid', className: 'bg-green-100 text-green-700' },
  pending: { label: '₹ Pending', className: 'bg-amber-100 text-amber-700' },
  not_required: null,
};

export default function TokenCard({ token, onComplete, onSkip, onHold, onUnhold, onMarkPaid, isCurrent }) {
  const badge = PAYMENT_BADGE[token.paymentStatus];
  const isHeld = token.status === 'held';

  return (
    <div className={`rounded-xl border p-4 flex items-center justify-between gap-4 transition-all
      ${isCurrent ? 'border-sky-400 bg-sky-50 shadow-md' : isHeld ? 'border-orange-300 bg-orange-50' : 'border-slate-200 bg-white'}`}
    >
      <div className="flex items-center gap-4">
        <span className={`text-2xl font-bold w-12 text-center
          ${isCurrent ? 'text-sky-600' : 'text-slate-400'}`}>
          #{token.tokenNumber}
        </span>
        <div>
          <p className="font-semibold text-slate-800">{token.patientName}</p>
          <p className="text-xs text-slate-400">{token.patientPhone}</p>
        </div>
        {badge && (
          <span className={`text-xs font-medium px-2 py-1 rounded-full ${badge.className}`}>
            {badge.label} {token.amount ? `₹${token.amount}` : ''}
          </span>
        )}
        {isHeld && (
          <span className="text-xs font-medium px-2 py-1 rounded-full bg-orange-100 text-orange-700">
            On Hold
          </span>
        )}
      </div>

      <div className="flex gap-2">
        {token.paymentStatus === 'pending' && (
          <button
            onClick={() => onMarkPaid(token._id)}
            className="bg-sky-500 hover:bg-sky-600 text-white text-sm px-3 py-1.5 rounded-lg transition"
          >
            Mark Paid
          </button>
        )}
        {isHeld ? (
          <button
            onClick={() => onUnhold(token._id)}
            className="bg-orange-500 hover:bg-orange-600 text-white text-sm px-3 py-1.5 rounded-lg transition"
          >
            Resume
          </button>
        ) : isCurrent ? (
          <>
            <button
              onClick={() => onComplete(token._id)}
              className="bg-green-500 hover:bg-green-600 text-white text-sm px-3 py-1.5 rounded-lg transition"
            >
              Done
            </button>
            <button
              onClick={() => onHold(token._id)}
              className="bg-orange-400 hover:bg-orange-500 text-white text-sm px-3 py-1.5 rounded-lg transition"
            >
              Hold
            </button>
            <button
              onClick={() => onSkip(token._id)}
              className="bg-amber-400 hover:bg-amber-500 text-white text-sm px-3 py-1.5 rounded-lg transition"
            >
              Skip
            </button>
          </>
        ) : null}
      </div>
    </div>
  );
}
