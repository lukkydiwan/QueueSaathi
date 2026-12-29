import { useState } from 'react';
import { formatTimeInIndia } from '../lib/time.js';
import BreakDialog from './BreakDialog.jsx';
import Dialog from './Dialog.jsx';
import Notice from './Notice.jsx';
import TokenSlip from './TokenSlip.jsx';
import WalkInDialog from './WalkInDialog.jsx';

const waitLabel = ({ ahead, waitMins }) => (ahead === 0 ? 'Next' : `about ${waitMins} min`);

/**
 * Everything needed to run one doctor's queue. Used by the doctor, reception and demo screens.
 * `youPhone` marks the demo visitor's own token.
 */
export default function QueuePanel({ queue, actions, busy, error, onClearError, youPhone }) {
  const { doctor, current, tokens } = queue;
  const [dialog, setDialog] = useState(null); // 'break' | 'walk-in' | 'finish-first'
  const waiting = tokens.filter((token) => token.status === 'waiting');
  const held = tokens.filter((token) => token.status === 'held');

  const isYou = (token) => Boolean(youPhone) && token.patientPhone === youPhone;

  const open = (name) => {
    onClearError();
    setDialog(name);
  };
  const close = () => {
    onClearError();
    setDialog(null);
  };

  const handleCallNext = () => (current ? open('finish-first') : actions.callNext(doctor.id));

  async function finishThenCall(action) {
    setDialog(null);
    if (await actions[action](current.id)) await actions.callNext(doctor.id);
  }

  const payButton = (token) => token.paymentStatus === 'pending' && (
    <button type="button" disabled={busy} onClick={() => actions.markPaid(token.id)} className="btn-secondary">Mark paid</button>
  );

  return (
    <div className="space-y-5">
      {error && dialog !== 'walk-in' && <Notice tone="error">{error}</Notice>}

      {doctor.breakUntil && new Date(doctor.breakUntil) > new Date() && (
        <Notice
          action={(
            <button type="button" disabled={busy} onClick={() => actions.endBreak(doctor.id)} className="btn-secondary">
              {doctor.onBreak ? 'End break' : 'Cancel break'}
            </button>
          )}
        >
          {doctor.onBreak
            ? `On a break until ${formatTimeInIndia(doctor.breakUntil)}. Waiting patients have been told.`
            : `Break planned from ${formatTimeInIndia(doctor.breakFrom)} to ${formatTimeInIndia(doctor.breakUntil)}.`}
        </Notice>
      )}

      <section aria-labelledby={`now-${doctor.id}`}>
        <h3 id={`now-${doctor.id}`} className="mb-2 text-sm font-semibold">With the doctor now</h3>
        {current ? (
          <TokenSlip token={current} tone="current" isYou={isYou(current)}>
            <div className="flex flex-wrap gap-2">
              {payButton(current)}
              <button type="button" disabled={busy} onClick={() => actions.complete(current.id)} className="btn-primary">Done</button>
              <button type="button" disabled={busy} onClick={() => actions.hold(current.id)} className="btn-secondary">Hold</button>
              <button type="button" disabled={busy} onClick={() => actions.skip(current.id)} className="btn-secondary">Skip</button>
            </div>
          </TokenSlip>
        ) : (
          <p className="rounded-xl border border-dashed border-line px-4 py-5 text-center text-sm text-muted">No patient called yet</p>
        )}
      </section>

      <button
        type="button"
        onClick={handleCallNext}
        disabled={busy || doctor.onBreak || waiting.length === 0}
        className="btn-primary min-h-[56px] w-full text-lg"
      >
        {waiting.length > 0 ? `Call next: token ${waiting[0].tokenNumber}` : 'Nobody is waiting'}
      </button>

      <section aria-labelledby={`waiting-${doctor.id}`}>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 id={`waiting-${doctor.id}`} className="text-sm font-semibold">Waiting ({waiting.length})</h3>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => open('walk-in')} className="btn-secondary">Add walk-in</button>
            {!doctor.breakUntil || new Date(doctor.breakUntil) <= new Date() ? (
              <button type="button" onClick={() => open('break')} className="btn-secondary">Take a break</button>
            ) : null}
          </div>
        </div>
        {waiting.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line px-4 py-5 text-center text-sm text-muted">
            New WhatsApp bookings and walk-ins appear here
          </p>
        ) : (
          <ol className="space-y-2">
            {waiting.map((token) => (
              <li key={token.id}>
                <TokenSlip token={token} isYou={isYou(token)}>
                  <div className="flex items-center gap-3">
                    <span className="text-sm text-muted">{waitLabel(token)}</span>
                    {payButton(token)}
                  </div>
                </TokenSlip>
              </li>
            ))}
          </ol>
        )}
      </section>

      {held.length > 0 && (
        <section aria-labelledby={`held-${doctor.id}`}>
          <h3 id={`held-${doctor.id}`} className="mb-2 text-sm font-semibold">On hold ({held.length})</h3>
          <ul className="space-y-2">
            {held.map((token) => (
              <li key={token.id}>
                <TokenSlip token={token} tone="held" isYou={isYou(token)}>
                  <div className="flex flex-wrap gap-2">
                    {payButton(token)}
                    <button type="button" disabled={busy} onClick={() => actions.unhold(token.id)} className="btn-secondary">Resume</button>
                    <button type="button" disabled={busy} onClick={() => actions.skip(token.id)} className="btn-secondary">Skip</button>
                  </div>
                </TokenSlip>
              </li>
            ))}
          </ul>
        </section>
      )}

      {dialog === 'break' && (
        <BreakDialog onClose={close} onConfirm={(from, until) => actions.startBreak(doctor.id, from, until)} />
      )}
      {dialog === 'walk-in' && (
        <WalkInDialog
          doctorName={doctor.name} error={error} onClose={close}
          onAdd={(patient) => actions.addWalkIn(doctor.id, patient)}
        />
      )}
      {dialog === 'finish-first' && current && (
        <Dialog title={`Token ${current.tokenNumber} is still with the doctor`} onClose={close}>
          <p className="mt-1 text-sm text-muted">What should happen to {current.patientName}? The next patient is called straight after.</p>
          <div className="mt-4 grid gap-2">
            <button type="button" onClick={() => finishThenCall('complete')} className="btn-primary">Visit is done</button>
            <button type="button" onClick={() => finishThenCall('hold')} className="btn-secondary">Put on hold</button>
            <button type="button" onClick={() => finishThenCall('skip')} className="btn-secondary">Skip</button>
            <button type="button" onClick={close} className="btn text-muted hover:text-ink">Go back</button>
          </div>
        </Dialog>
      )}
    </div>
  );
}
