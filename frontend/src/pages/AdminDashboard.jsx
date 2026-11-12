import { useState, useEffect, useCallback } from 'react';
import { io } from 'socket.io-client';
import axios from 'axios';
import { useAuth } from '../context/AuthContext.jsx';
import TokenCard from '../components/TokenCard.jsx';

export default function AdminDashboard() {
  const { staff, logout } = useAuth();
  const [queues, setQueues] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedDoctor, setExpandedDoctor] = useState(null);

  const headers = { Authorization: `Bearer ${staff?.token}` };

  const fetchAll = useCallback(async () => {
    const { data } = await axios.get(`/api/queue/${staff.clinicId}/all/queues`, { headers });
    setQueues(data.queues);
    setLoading(false);
  }, [staff.clinicId]);

  useEffect(() => {
    fetchAll();

    const socket = io({ transports: ['websocket'] });

    // Join all doctor rooms for this clinic
    socket.emit('join:clinic', { clinicId: staff.clinicId });

    socket.on('token:new', fetchAll);
    socket.on('token:called', fetchAll);
    socket.on('token:completed', fetchAll);
    socket.on('token:skipped', fetchAll);
    socket.on('token:held', fetchAll);
    socket.on('token:unhold', fetchAll);
    socket.on('token:payment_updated', fetchAll);
    socket.on('doctor:available', fetchAll);

    return () => socket.disconnect();
  }, [staff.clinicId]);

  async function markPaid(tokenId) {
    await axios.patch(`/api/queue/token/${tokenId}/paid`, {}, { headers });
    fetchAll();
  }

  const totalWaiting = queues.reduce((sum, q) => sum + q.tokens.filter(t => t.status === 'waiting').length, 0);
  const totalPending = queues.reduce((sum, q) => sum + q.tokens.filter(t => t.paymentStatus === 'pending').length, 0);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
        <div>
          <h1 className="font-bold text-sky-600 text-lg">QueueSaathi</h1>
          <p className="text-xs text-slate-500">{staff.name} · Reception · {staff.clinicName}</p>
        </div>
        <button onClick={logout}
          className="border border-slate-300 text-slate-600 text-sm px-4 py-1.5 rounded-lg hover:bg-slate-50">
          Logout
        </button>
      </header>

      <main className="max-w-3xl mx-auto px-4 py-6 space-y-6">
        {/* Summary stats */}
        <div className="grid grid-cols-3 gap-4">
          <div className="bg-white rounded-xl border border-slate-200 p-4 text-center">
            <p className="text-3xl font-bold text-sky-600">{queues.length}</p>
            <p className="text-sm text-slate-500 mt-1">Doctors</p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 text-center">
            <p className="text-3xl font-bold text-slate-700">{totalWaiting}</p>
            <p className="text-sm text-slate-500 mt-1">Total Waiting</p>
          </div>
          <div className="bg-white rounded-xl border border-slate-200 p-4 text-center">
            <p className="text-3xl font-bold text-amber-500">{totalPending}</p>
            <p className="text-sm text-slate-500 mt-1">Pending Payment</p>
          </div>
        </div>

        {/* Doctor list */}
        {loading ? (
          <p className="text-slate-400 text-sm text-center py-8">Loading...</p>
        ) : (
          <div className="space-y-3">
            {queues.map(({ doctor, tokens }) => {
              const waiting = tokens.filter(t => t.status === 'waiting').length;
              const held = tokens.filter(t => t.status === 'held').length;
              const called = tokens.find(t => t.status === 'called');
              const isOpen = expandedDoctor === doctor.id;

              return (
                <div key={doctor.id} className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                  {/* Doctor header — click to expand */}
                  <button
                    onClick={() => setExpandedDoctor(isOpen ? null : doctor.id)}
                    className="w-full flex items-center justify-between px-5 py-4 hover:bg-slate-50 transition"
                  >
                    <div className="flex items-center gap-3">
                      <span className={`w-2.5 h-2.5 rounded-full ${doctor.isAvailable ? 'bg-green-400' : 'bg-amber-400'}`} />
                      <div className="text-left">
                        <p className="font-semibold text-slate-800">{doctor.name}</p>
                        {doctor.specialty && <p className="text-xs text-slate-400">{doctor.specialty}</p>}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      {called && (
                        <span className="text-xs bg-sky-100 text-sky-700 px-2 py-1 rounded-full font-medium">
                          Now: #{called.tokenNumber}
                        </span>
                      )}
                      <span className="text-xs bg-slate-100 text-slate-600 px-2 py-1 rounded-full">
                        {waiting} waiting{held > 0 ? ` · ${held} held` : ''}
                      </span>
                      <span className="text-slate-400 text-sm">{isOpen ? '▲' : '▼'}</span>
                    </div>
                  </button>

                  {/* Expanded token list */}
                  {isOpen && (
                    <div className="border-t border-slate-100 px-4 py-3 space-y-2">
                      {tokens.length === 0 ? (
                        <p className="text-slate-400 text-sm text-center py-4">No patients in queue</p>
                      ) : (
                        tokens.map((t) => (
                          <TokenCard
                            key={t._id}
                            token={t}
                            isCurrent={t.status === 'called'}
                            onMarkPaid={markPaid}
                            onHold={() => {}}
                            onUnhold={() => {}}
                            onComplete={() => {}}
                            onSkip={() => {}}
                          />
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
