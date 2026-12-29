import { useCallback, useEffect, useRef, useState } from 'react';
import { api, errorMessage, isSignedOut, withToken } from '../lib/api.js';

/**
 * The live state of one doctor's queue, or of every queue in the clinic when doctorId is not
 * given. All state comes from the server, so refreshing the page loses nothing.
 */
export function useQueues({ clinicId, doctorId, token, onSignedOut }) {
  const [queues, setQueues] = useState(null); // null until the first load
  const [loadError, setLoadError] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [busy, setBusy] = useState(false);
  const latest = useRef(0);
  const signedOut = useRef(onSignedOut);
  signedOut.current = onSignedOut;

  const refresh = useCallback(async () => {
    const request = (latest.current += 1);
    try {
      const { data } = await api.get(`/queue/${clinicId}/${doctorId ?? 'all/queues'}`, withToken(token));
      if (request !== latest.current) return; // a newer answer is on its way
      setQueues(data.queues ?? [data.queue]);
      setLoadError(null);
    } catch (err) {
      if (isSignedOut(err)) signedOut.current();
      else if (request === latest.current) setLoadError(errorMessage(err));
    }
  }, [clinicId, doctorId, token]);

  // A break starts and ends by the clock, with no event from the server.
  useEffect(() => {
    const now = Date.now();
    const times = (queues ?? [])
      .flatMap(({ doctor }) => [doctor.breakFrom, doctor.breakUntil])
      .map((time) => (time ? Date.parse(time) - now : 0))
      .filter((delay) => delay > 0);
    if (times.length === 0) return undefined;
    const timer = setTimeout(refresh, Math.min(...times) + 500);
    return () => clearTimeout(timer);
  }, [queues, refresh]);

  /** Runs a change, then reloads. Resolves to true when it worked. */
  const run = useCallback(async (request) => {
    setBusy(true);
    setActionError(null);
    try {
      await request();
      return true;
    } catch (err) {
      if (isSignedOut(err)) signedOut.current();
      else setActionError(errorMessage(err));
      return false;
    } finally {
      await refresh();
      setBusy(false);
    }
  }, [refresh]);

  const post = (path, body = {}) => run(() => api.post(`/queue/${clinicId}/${path}`, body, withToken(token)));
  const patch = (id, action) => run(() => api.patch(`/queue/token/${id}/${action}`, {}, withToken(token)));

  const actions = {
    callNext: (doctor) => post(`${doctor}/next`),
    addWalkIn: (doctor, patient) => post(`${doctor}/walk-in`, patient),
    startBreak: (doctor, breakFrom, breakUntil) => post(`${doctor}/break`, { breakFrom, breakUntil }),
    endBreak: (doctor) => post(`${doctor}/available`),
    complete: (id) => patch(id, 'complete'),
    hold: (id) => patch(id, 'hold'),
    unhold: (id) => patch(id, 'unhold'),
    skip: (id) => patch(id, 'skip'),
    markPaid: (id) => patch(id, 'paid'),
  };

  return { queues, loadError, actionError, clearActionError: () => setActionError(null), busy, refresh, actions };
}
