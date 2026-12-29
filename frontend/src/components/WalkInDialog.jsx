import { useState } from 'react';
import Dialog from './Dialog.jsx';

export default function WalkInDialog({ doctorName, onAdd, error, onClose }) {
  const [patientName, setPatientName] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setSaving(true);
    const added = await onAdd({ patientName, patientPhone: patientPhone.trim() || undefined });
    setSaving(false);
    if (added) onClose();
  }

  return (
    <Dialog title="Add a walk-in patient" onClose={onClose}>
      <p className="mt-1 text-sm text-muted">They join the same queue as WhatsApp bookings for {doctorName}.</p>
      <form onSubmit={handleSubmit} className="mt-4 space-y-4">
        <label className="block text-sm font-medium">
          Patient name
          <input
            value={patientName} onChange={(e) => setPatientName(e.target.value)}
            required minLength={2} maxLength={60} autoComplete="off" className="field"
          />
        </label>
        <label className="block text-sm font-medium">
          Phone number <span className="font-normal text-muted">(optional, for turn alerts)</span>
          <input
            type="tel" value={patientPhone} onChange={(e) => setPatientPhone(e.target.value)}
            placeholder="98765 43210" autoComplete="off" className="field"
          />
        </label>
        {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
        <div className="flex gap-3">
          <button type="button" onClick={onClose} className="btn-secondary flex-1">Cancel</button>
          <button type="submit" disabled={saving} className="btn-primary flex-1">{saving ? 'Adding…' : 'Add to queue'}</button>
        </div>
      </form>
    </Dialog>
  );
}
