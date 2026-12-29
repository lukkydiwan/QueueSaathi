import { useState } from 'react';
import { useAuth } from '../context/AuthContext.jsx';
import { useQueue } from '../hooks/useQueue.js';
import LiveBadge from '../components/LiveBadge.jsx';
import TokenCard from '../components/TokenCard.jsx';
import BreakModal from '../components/BreakModal.jsx';

export default function Dashboard() {
  const { staff, logout } = useAuth();
  const { liveStatus, tokens, loading, callNext, complete, skip, hold, unhold, setBreak, endBreak, markPaid } = useQueue(
    staff.clinicId,
    staff.doctorId
  );
  const [currentToken, setCurrentToken] = useState(null);
  const [showBreak, setShowBreak] = useState(false);
  const [onBreak, setOnBreak] = useState(false);

  async function handleCallNext() {
    const token = await callNext();
    if (token) setCurrentToken(token);
  }

  async function handleComplete(id) {
    await complete(id);
    setCurrentToken(null);
  }

  async function handleSkip(id) {
    await skip(id);
    setCurrentToken(null);
  }

  async function handleHold(id) {
    await hold(id);
    setCurrentToken(null);
  }

  async function handleUnhold(id) {
    await unhold(id);
  }

  async function handleBreak(from, until) {
    await setBreak(from, until);
    setOnBreak(true);
  }

  async function handleEndBreak() {
    await endBreak();
    setOnBreak(false);
  }

  return (
    <div className="min-h-screen bg-slate-50">
      {showBreak && (
        <BreakModal onConfirm={handleBreak} onClose={() => setShowBreak(false)} />
      )}

      {/* Header */}
      <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
        <div>
          <h1 className="font-bold text-sky-600 text-lg">QueueSaathi</h1>
          <p className="text-xs text-slate-500">{staff.name} · {staff.clinicName}</p>
        </div>
        <div className="flex items-center gap-2">
          <LiveBadge status={liveStatus} />
          {onBreak ? (
            <button onClick={handleEndBreak}
              className="bg-green-500 hover:bg-green-600 text-white text-sm px-4 py-1.5 rounded-lg">
              End Break
            </button>
          ) : (
            <button onClick={() => setShowBreak(true)}
              className="bg-amber-400 hover:bg-amber-500 text-white text-sm px-4 py-1.5 rounded-lg">
              Go on Break
            </button>
          )}
          <button onClick={logout}
            className="border border-slate-300 text-slate-600 text-sm px-4 py-1.5 rounded-lg hover:bg-slate-50">
            Logout
          </button>
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-6 space-y-6">
        {/* Stats */}
        <div className="grid grid-cols-2 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4 text-center">
            <p className="text-3xl font-bold text-sky-600">{tokens.length}</p>
            <p className="text-sm text-slate-500 mt-1">Waiting</p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 text-center">
            <p className="text-3xl font-bold text-slate-700">
              {currentToken ? `#${currentToken.tokenNumber}` : '—'}
            </p>
            <p className="text-sm text-slate-500 mt-1">Current Token</p>
          </div>
        </div>

        {/* Call Next */}
        {!onBreak && (
          <button
            onClick={handleCallNext}
            disabled={tokens.length === 0}
            className="w-full bg-sky-500 hover:bg-sky-600 disabled:opacity-40 text-white font-semibold py-3 rounded-xl text-lg transition"
          >
            Call Next Patient
          </button>
        )}

        {onBreak && (
          <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-center text-amber-700 font-medium">
            You are on a break. Patients have been notified.
          </div>
        )}

        {/* Current token */}
        {currentToken && (
          <div>
            <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2">Current</h2>
            <TokenCard
              token={currentToken}
              isCurrent={true}
              onComplete={handleComplete}
              onSkip={handleSkip}
              onHold={handleHold}
              onUnhold={handleUnhold}
              onMarkPaid={markPaid}
            />
          </div>
        )}

        {/* Queue */}
        <div>
          <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wide mb-2">
            Queue ({tokens.length})
          </h2>
          {loading ? (
            <p className="text-slate-400 text-sm text-center py-8">Loading...</p>
          ) : tokens.length === 0 ? (
            <p className="text-slate-400 text-sm text-center py-8">No patients in queue</p>
          ) : (
            <div className="space-y-2">
              {tokens.map((t) => (
                <TokenCard key={t._id} token={t} isCurrent={false} onHold={handleHold} onUnhold={handleUnhold} onMarkPaid={markPaid} />
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
