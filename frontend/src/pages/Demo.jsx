import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import LiveBadge from '../components/LiveBadge.jsx';
import Loadable from '../components/Loadable.jsx';
import Notice from '../components/Notice.jsx';
import PatientChat from '../components/PatientChat.jsx';
import QueuePanel from '../components/QueuePanel.jsx';
import { useChat } from '../hooks/useChat.js';
import { useLive } from '../hooks/useLive.js';
import { useQueues } from '../hooks/useQueues.js';
import { errorMessage, isSignedOut } from '../lib/api.js';
import { createDemo, forgetDemo, readDemo, resetDemo } from '../lib/demo.js';

export default function Demo() {
  const [demo, setDemo] = useState(readDemo);
  const [ended, setEnded] = useState(false);

  const handleEnded = useCallback(() => {
    forgetDemo();
    setDemo(null);
    setEnded(true);
  }, []);

  if (!demo) return <StartCard ended={ended} onStarted={setDemo} />;
  // The key gives a reset demo completely fresh state.
  return <DemoRoom key={demo.clinicId} demo={demo} onReset={setDemo} onEnded={handleEnded} />;
}

function StartCard({ ended, onStarted }) {
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState(null);

  async function start() {
    setStarting(true);
    setError(null);
    try {
      onStarted(await createDemo());
    } catch (err) {
      setError(errorMessage(err));
      setStarting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="card w-full max-w-md p-6 text-center sm:p-8">
        <h1 className="text-2xl font-bold">{ended ? 'This demo has ended' : 'Try QueueSaathi'}</h1>
        <p className="mt-2 text-muted">
          {ended ? 'Demo clinics are deleted after 24 hours. You can start a new one now.' : 'You get your own demo clinic with fictional patients. No login needed.'}
        </p>
        {error && <div className="mt-4 text-left"><Notice tone="error">{error}</Notice></div>}
        <button type="button" onClick={start} disabled={starting} className="btn-primary mt-6 w-full text-base">
          {starting ? 'Setting up your clinic…' : 'Start the demo'}
        </button>
        <Link to="/" className="btn mt-2 text-muted hover:text-ink">Back to home</Link>
      </div>
    </main>
  );
}

/** The next thing to try, based on what the visitor has done so far. */
function nextStep(visit) {
  switch (visit?.status) {
    case undefined:
      return 'Step 1: book a token in the patient’s chat.';
    case 'waiting':
      return visit.ahead > 0
        ? `Step 2: you have token ${visit.tokenNumber} with ${visit.doctorName}. On the doctor’s side, call patients until it’s your turn.`
        : `Step 2: you are next. Press “Call next” on ${visit.doctorName}’s side.`;
    case 'called':
      return 'Step 3: the alert is in the patient’s chat. Press “Done” on the doctor’s side to finish the visit.';
    case 'held':
      return `Token ${visit.tokenNumber} is on hold. Press “Resume” on the doctor’s side to put it back.`;
    case 'completed':
      return 'That’s the whole visit. Book again, add a walk-in, or reset the demo.';
    default:
      return `Token ${visit.tokenNumber} was ${visit.status}. Book again in the patient’s chat.`;
  }
}

function DemoRoom({ demo, onReset, onEnded }) {
  const chatState = useChat({ token: demo.visitorToken, onEnded });
  const queueState = useQueues({ clinicId: demo.clinicId, token: demo.staffToken, onSignedOut: onEnded });
  const { chat } = chatState;
  const { queues } = queueState;

  const status = useLive({
    token: demo.visitorToken,
    onChange: (event) => {
      chatState.refresh();
      if (event !== 'chat:changed') queueState.refresh();
    },
  });

  const [side, setSide] = useState('patient'); // which side a phone shows
  const [doctorId, setDoctorId] = useState(null);
  const [resetting, setResetting] = useState(false);
  const [resetError, setResetError] = useState(null);

  // Follow the visitor: show the doctor they booked with.
  const visit = chat?.visit;
  const visitKey = visit ? `${visit.doctorId}:${visit.tokenNumber}` : null;
  useEffect(() => {
    if (visit) setDoctorId(visit.doctorId);
  }, [visitKey]);

  // On a phone only one side is visible, so mark the other when something new is waiting there.
  const replies = chat?.messages.filter((message) => message.from === 'clinic').length ?? 0;
  const [seenReplies, setSeenReplies] = useState(null);
  const [seenVisit, setSeenVisit] = useState(null);
  useEffect(() => {
    if (!chat) return;
    if (side === 'patient' || seenReplies === null) setSeenReplies(replies);
    if (side === 'doctor') setSeenVisit(visitKey);
  }, [chat, side, replies, visitKey, seenReplies]);
  const unread = side === 'doctor' && seenReplies !== null ? replies - seenReplies : 0;
  const hasNewBooking = side === 'patient' && visit?.status === 'waiting' && seenVisit !== visitKey;

  async function reset() {
    setResetting(true);
    setResetError(null);
    try {
      onReset(await resetDemo(demo));
    } catch (err) {
      if (isSignedOut(err)) onEnded();
      else {
        setResetError(errorMessage(err));
        setResetting(false);
      }
    }
  }

  const queue = queues?.find(({ doctor }) => doctor.id === doctorId) ?? queues?.[0];
  const sideButton = (name, label, badge) => (
    <button
      type="button" aria-pressed={side === name} onClick={() => setSide(name)}
      className={`flex min-h-[48px] flex-1 items-center justify-center gap-2 border-b-4 font-semibold
        ${side === name ? 'border-teal-700 text-teal-800' : 'border-transparent text-muted'}`}
    >
      {label}
      {badge}
    </button>
  );

  return (
    <div className="flex h-dvh flex-col">
      <header className="border-b border-line bg-white">
        <div className="flex flex-wrap items-center gap-x-4 px-4 py-2">
          <h1 className="order-1"><Link to="/" className="font-bold text-teal-800">QueueSaathi</Link></h1>
          <p className="order-3 w-full text-sm text-muted sm:order-2 sm:w-auto">Demo mode: messages are simulated</p>
          <div className="order-2 ml-auto flex items-center gap-4 sm:order-3">
            <LiveBadge status={status} />
            <button type="button" onClick={reset} disabled={resetting} className="btn-secondary">
              {resetting ? 'Resetting…' : 'Reset demo'}
            </button>
          </div>
        </div>
        {chat && <p role="status" className="border-t border-line bg-teal-50 px-4 py-2 text-sm font-medium text-teal-900">{nextStep(visit)}</p>}
        {resetError && <div className="px-4 py-2"><Notice tone="error">{resetError}</Notice></div>}
        <div role="group" aria-label="Choose a side" className="flex border-t border-line lg:hidden">
          {sideButton('patient', 'Patient', unread > 0 && (
            <span className="rounded-full bg-amber-300 px-2 text-sm text-amber-950">{unread}<span className="sr-only"> new messages</span></span>
          ))}
          {sideButton('doctor', 'Doctor', hasNewBooking && (
            <span className="rounded-full bg-amber-300 px-2 text-sm text-amber-950">New booking</span>
          ))}
        </div>
      </header>

      <main className="grid min-h-0 flex-1 lg:grid-cols-[400px_1fr]">
        <section aria-label="Patient’s chat" className={`min-h-0 border-line lg:block lg:border-r ${side === 'patient' ? '' : 'hidden'}`}>
          <PatientChat
            chat={chat} loadError={chatState.loadError} sendError={chatState.sendError}
            pending={chatState.pending} busy={chatState.busy}
            onSend={chatState.send} onPay={chatState.pay} onRetry={chatState.refresh}
          />
        </section>

        <section aria-label="Doctor’s dashboard" className={`min-h-0 overflow-y-auto lg:block ${side === 'doctor' ? '' : 'hidden'}`}>
          <div className="mx-auto max-w-2xl px-4 py-5">
            <Loadable data={queues} error={queueState.loadError} onRetry={queueState.refresh}>
              <div role="group" aria-label="Choose a doctor" className="mb-5 grid grid-cols-2 gap-3">
                {queues?.map(({ doctor, tokens }) => {
                  const isSelected = doctor.id === queue.doctor.id;
                  return (
                    <button
                      key={doctor.id} type="button" aria-pressed={isSelected} onClick={() => setDoctorId(doctor.id)}
                      className={`min-h-[56px] rounded-xl border px-3 py-2 text-left
                        ${isSelected ? 'border-teal-700 bg-white ring-1 ring-teal-700' : 'border-line bg-white hover:bg-canvas'}`}
                    >
                      <span className="block font-semibold">{doctor.name}</span>
                      <span className="text-sm text-muted">{tokens.filter((token) => token.status === 'waiting').length} waiting</span>
                    </button>
                  );
                })}
              </div>
              {queue && (
                <QueuePanel
                  key={queue.doctor.id} queue={queue} actions={queueState.actions} busy={queueState.busy}
                  error={queueState.actionError} onClearError={queueState.clearActionError} youPhone={chat?.phone}
                />
              )}
            </Loadable>
          </div>
        </section>
      </main>
    </div>
  );
}
