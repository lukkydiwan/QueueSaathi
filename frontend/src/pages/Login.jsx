import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { homeFor, useAuth } from '../context/AuthContext.jsx';
import { api, errorMessage } from '../lib/api.js';

export default function Login() {
  const { staff, login } = useAuth();
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  if (staff) return <Navigate to={homeFor(staff)} replace />;

  async function handleSubmit(event) {
    event.preventDefault();
    setLoading(true);
    setError('');
    try {
      const { data } = await api.post('/auth/login', { phone, pin });
      login(data);
    } catch (err) {
      setError(errorMessage(err));
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4">
      <div className="card w-full max-w-sm p-6 sm:p-8">
        <h1 className="text-2xl font-bold">Staff login</h1>
        <p className="mt-1 text-sm text-muted">For doctors and reception at clinics using QueueSaathi.</p>
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          <label className="block text-sm font-medium">
            Phone number
            <input
              type="tel" value={phone} onChange={(e) => setPhone(e.target.value)}
              placeholder="98765 43210" autoComplete="username" required className="field"
            />
          </label>
          <label className="block text-sm font-medium">
            4-digit PIN
            <input
              type="password" value={pin} onChange={(e) => setPin(e.target.value)}
              inputMode="numeric" pattern="\d{4}" title="Four digits" maxLength={4}
              autoComplete="current-password" required className="field"
            />
          </label>
          {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
          <button type="submit" disabled={loading} className="btn-primary w-full">{loading ? 'Logging in…' : 'Log in'}</button>
        </form>
      </div>
    </main>
  );
}
