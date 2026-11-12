import { useState } from 'react';

export default function BreakModal({ onConfirm, onClose }) {
  const [from, setFrom] = useState('');
  const [until, setUntil] = useState('');

  function handleSubmit(e) {
    e.preventDefault();
    const today = new Date().toISOString().split('T')[0];
    onConfirm(new Date(`${today}T${from}`), new Date(`${today}T${until}`));
    onClose();
  }

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
      <div className="bg-white rounded-2xl shadow-xl p-6 w-80">
        <h2 className="text-lg font-semibold mb-4">Set Break Time</h2>
        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="text-sm text-slate-600">From</label>
            <input type="time" value={from} onChange={(e) => setFrom(e.target.value)} required
              className="w-full border rounded-lg px-3 py-2 mt-1 focus:outline-none focus:ring-2 focus:ring-sky-400" />
          </div>
          <div>
            <label className="text-sm text-slate-600">Until</label>
            <input type="time" value={until} onChange={(e) => setUntil(e.target.value)} required
              className="w-full border rounded-lg px-3 py-2 mt-1 focus:outline-none focus:ring-2 focus:ring-sky-400" />
          </div>
          <div className="flex gap-2 pt-2">
            <button type="button" onClick={onClose}
              className="flex-1 border border-slate-300 text-slate-600 rounded-lg py-2 text-sm hover:bg-slate-50">
              Cancel
            </button>
            <button type="submit"
              className="flex-1 bg-sky-500 hover:bg-sky-600 text-white rounded-lg py-2 text-sm">
              Confirm
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
