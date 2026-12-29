import { useState } from 'react';
import Loadable from '../components/Loadable.jsx';
import QueuePanel from '../components/QueuePanel.jsx';
import StaffHeader from '../components/StaffHeader.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useLive } from '../hooks/useLive.js';
import { useQueues } from '../hooks/useQueues.js';

const count = (tokens, status) => tokens.filter((token) => token.status === status).length;

function Stat({ value, label }) {
  return (
    <div className="card p-4 text-center">
      <p className="text-3xl font-bold tabular-nums">{value}</p>
      <p className="mt-1 text-sm text-muted">{label}</p>
    </div>
  );
}

/** Reception: every doctor's queue on one page. */
export default function AdminDashboard() {
  const { staff, logout } = useAuth();
  const { queues, loadError, actionError, clearActionError, busy, refresh, actions } = useQueues({
    clinicId: staff.clinicId, token: staff.token, onSignedOut: logout,
  });
  const status = useLive({ token: staff.token, onChange: refresh });
  const [openDoctor, setOpenDoctor] = useState(null);

  const everyone = (queues ?? []).flatMap(({ current, tokens }) => (current ? [current, ...tokens] : tokens));
  const toggle = (id) => {
    clearActionError();
    setOpenDoctor(openDoctor === id ? null : id);
  };

  return (
    <div className="min-h-screen">
      <StaffHeader status={status} role="Reception" />
      <main className="mx-auto max-w-3xl px-4 py-6">
        <Loadable data={queues} error={loadError} onRetry={refresh}>
          <div className="grid grid-cols-3 gap-3">
            <Stat value={queues?.length} label="Doctors" />
            <Stat value={count(everyone, 'waiting')} label="Waiting" />
            <Stat value={everyone.filter((token) => token.paymentStatus === 'pending').length} label="To pay" />
          </div>
          <div className="mt-6 space-y-3">
            {queues?.map((queue) => {
              const { doctor, current, tokens } = queue;
              const isOpen = openDoctor === doctor.id;
              const held = count(tokens, 'held');
              return (
                <section key={doctor.id} className="card">
                  <h2>
                    <button
                      type="button" onClick={() => toggle(doctor.id)}
                      aria-expanded={isOpen} aria-controls={`queue-${doctor.id}`}
                      className="flex min-h-[64px] w-full flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-3 text-left hover:bg-canvas"
                    >
                      <span>
                        <span className="block font-semibold">{doctor.name}</span>
                        <span className="text-sm text-muted">{doctor.specialty}{doctor.onBreak ? ' · On a break' : ''}</span>
                      </span>
                      <span className="flex items-center gap-3 text-sm text-muted">
                        {current && <span className="font-medium text-teal-800">Now: {current.tokenNumber}</span>}
                        <span>{count(tokens, 'waiting')} waiting{held > 0 ? `, ${held} on hold` : ''}</span>
                        <span aria-hidden="true">{isOpen ? '▲' : '▼'}</span>
                      </span>
                    </button>
                  </h2>
                  {isOpen && (
                    <div id={`queue-${doctor.id}`} className="border-t border-line p-4">
                      <QueuePanel queue={queue} actions={actions} busy={busy} error={actionError} onClearError={clearActionError} />
                    </div>
                  )}
                </section>
              );
            })}
          </div>
        </Loadable>
      </main>
    </div>
  );
}
