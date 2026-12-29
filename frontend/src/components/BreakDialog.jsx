import { useState } from 'react';
import { clockInIndia, indiaTimeToday } from '../lib/time.js';
import Dialog from './Dialog.jsx';

const minutesFromNow = (minutes) => clockInIndia(new Date(Date.now() + minutes * 60_000));

export default function BreakDialog({ onConfirm, onClose }) {
  const [from, setFrom] = useState(() => minutesFromNow(0));
  const [until, setUntil] = useState(() => {
    const soon = minutesFromNow(30);
    return soon > from ? soon : '23:59'; // close to midnight
  });
  const isBackwards = until <= from;

  function handleSubmit(event) {
    event.preventDefault();
    if (isBackwards) return;
    onClose();
    onConfirm(indiaTimeToday(from), indiaTimeToday(until));
  }

  return (
    <Dialog title="Take a break" onClose={onClose}>
      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm font-medium">
            From
            <input type="time" value={from} onChange={(e) => setFrom(e.target.value)} required className="field" />
          </label>
          <label className="text-sm font-medium">
            Until
            <input type="time" value={until} onChange={(e) => setUntil(e.target.value)} required className="field" />
          </label>
        </div>
        <p className={`text-sm ${isBackwards ? 'text-red-800' : 'text-muted'}`} role={isBackwards ? 'alert' : undefined}>
          {isBackwards ? 'The break must end after it starts, on the same day.' : 'Waiting patients get a message. Times are India time.'}
        </p>
        <div className="flex gap-3">
          <button type="button" onClick={onClose} className="btn-secondary flex-1">Cancel</button>
          <button type="submit" className="btn-primary flex-1">Start break</button>
        </div>
      </form>
    </Dialog>
  );
}
