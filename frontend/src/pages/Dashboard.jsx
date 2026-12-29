import Loadable from '../components/Loadable.jsx';
import QueuePanel from '../components/QueuePanel.jsx';
import StaffHeader from '../components/StaffHeader.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useLive } from '../hooks/useLive.js';
import { useQueues } from '../hooks/useQueues.js';

/** A doctor's own queue. */
export default function Dashboard() {
  const { staff, logout } = useAuth();
  const { queues, loadError, actionError, clearActionError, busy, refresh, actions } = useQueues({
    clinicId: staff.clinicId, doctorId: staff.doctorId, token: staff.token, onSignedOut: logout,
  });
  const status = useLive({ token: staff.token, onChange: refresh });

  return (
    <div className="min-h-screen">
      <StaffHeader status={status} />
      <main className="mx-auto max-w-2xl px-4 py-6">
        <Loadable data={queues} error={loadError} onRetry={refresh}>
          {queues && <QueuePanel queue={queues[0]} actions={actions} busy={busy} error={actionError} onClearError={clearActionError} />}
        </Loadable>
      </main>
    </div>
  );
}
