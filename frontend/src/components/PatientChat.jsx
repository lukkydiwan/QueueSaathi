import { useEffect, useRef, useState } from 'react';
import { formatTimeInIndia } from '../lib/time.js';
import Loadable from './Loadable.jsx';
import Notice from './Notice.jsx';

/** WhatsApp shows *text* in bold. Everything stays plain text, so nothing typed can run as HTML. */
function MessageText({ text }) {
  return text.split(/(\*[^*\n]+\*)/).map((part, index) =>
    (/^\*[^*\n]+\*$/.test(part) ? <strong key={index}>{part.slice(1, -1)}</strong> : part));
}

function Bubble({ message, isPending }) {
  const isPatient = message.from === 'patient';
  const isAlert = message.text.startsWith('🔔');
  const color = isPatient ? 'self-end bg-[#d9fdd3]' : isAlert ? 'self-start bg-amber-100 ring-2 ring-amber-500' : 'self-start bg-white';
  return (
    <li className={`max-w-[85%] whitespace-pre-wrap break-words rounded-xl px-3 py-2 text-[15px] leading-snug shadow-sm ${color} ${isPending ? 'opacity-70' : ''}`}>
      <span className="sr-only">{isPatient ? 'You: ' : 'Clinic: '}</span>
      <MessageText text={message.text} />
      <span className="mt-1 block text-right text-xs text-slate-600">{isPending ? 'Sending…' : formatTimeInIndia(message.at)}</span>
    </li>
  );
}

export default function PatientChat({ chat, loadError, sendError, pending, busy, onSend, onPay, onRetry }) {
  const [text, setText] = useState('');
  const scroller = useRef(null);
  const messageCount = chat?.messages.length ?? 0;

  useEffect(() => {
    const box = scroller.current;
    if (box) box.scrollTop = box.scrollHeight;
  }, [messageCount, pending]);

  async function handleSubmit(event) {
    event.preventDefault();
    const message = text.trim();
    if (!message || busy) return;
    setText('');
    if (!(await onSend(message))) setText(message); // keep it for another try
  }

  return (
    <div className="flex h-full flex-col bg-[#efeae2]">
      <div className="flex items-center gap-3 bg-[#075e54] px-4 py-3 text-white">
        <span aria-hidden="true" className="flex h-10 w-10 items-center justify-center rounded-full bg-white/20 text-lg font-bold">
          {chat?.clinicName[0] ?? ''}
        </span>
        <div>
          <h2 className="font-semibold leading-tight">{chat?.clinicName ?? 'Clinic'}</h2>
          <p className="text-sm text-white/90">You are the patient</p>
        </div>
      </div>

      <div ref={scroller} tabIndex={0} aria-label="Messages" role="region" className="min-h-0 flex-1 overflow-y-auto p-3">
        <Loadable data={chat} error={loadError} onRetry={onRetry} loadingText="Opening the chat…" staleText="">
          <ol role="log" className="flex min-h-full flex-col justify-end gap-2">
            {messageCount === 0 && !pending && (
              <li className="self-center rounded-lg bg-white/80 px-4 py-3 text-center text-sm">
                This works like the clinic’s WhatsApp number.<br />Press <strong>Book</strong> below to get a token.
              </li>
            )}
            {chat?.messages.map((message) => <Bubble key={message.id} message={message} />)}
            {pending && <Bubble message={{ from: 'patient', text: pending }} isPending />}
          </ol>
        </Loadable>
      </div>

      {sendError && <div className="px-3 pb-2"><Notice tone="error">{sendError}</Notice></div>}

      {chat && (
        <div role="group" aria-label="Quick replies" className="flex flex-wrap gap-2 px-3 pb-2">
          {chat.payment && (
            <button type="button" disabled={busy} onClick={onPay} className="btn-primary">
              Pay ₹{chat.payment.amount} (simulated)
            </button>
          )}
          {chat.quickReplies.map(({ label, value }) => (
            <button
              key={value} type="button" disabled={busy} onClick={() => onSend(value)}
              className="btn border border-[#075e54] bg-white text-[#075e54] hover:bg-emerald-50 disabled:opacity-60"
            >
              {label}
            </button>
          ))}
        </div>
      )}

      <form onSubmit={handleSubmit} className="flex gap-2 bg-[#f0f2f5] p-3">
        <label className="flex-1">
          <span className="sr-only">Message to the clinic</span>
          <input
            value={text} onChange={(event) => setText(event.target.value)} maxLength={500}
            placeholder="Type a message" autoComplete="off" enterKeyHint="send"
            className="min-h-[44px] w-full rounded-full border border-slate-400 bg-white px-4 text-base"
          />
        </label>
        <button type="submit" disabled={busy || !text.trim()} className="btn rounded-full bg-[#075e54] text-white hover:bg-[#054c44] disabled:bg-slate-300 disabled:text-slate-700">
          Send
        </button>
      </form>
    </div>
  );
}
