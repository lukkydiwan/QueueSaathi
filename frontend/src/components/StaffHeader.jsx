import { useAuth } from '../context/AuthContext.jsx';
import LiveBadge from './LiveBadge.jsx';

export default function StaffHeader({ status, role }) {
  const { staff, logout } = useAuth();
  return (
    <header className="border-b border-line bg-white">
      <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 py-3">
        <div>
          <h1 className="font-bold text-teal-800">QueueSaathi</h1>
          <p className="text-sm text-muted">{[staff.name, role, staff.clinicName].filter(Boolean).join(' · ')}</p>
        </div>
        <div className="flex items-center gap-4">
          <LiveBadge status={status} />
          <button type="button" onClick={logout} className="btn-secondary">Log out</button>
        </div>
      </div>
    </header>
  );
}
