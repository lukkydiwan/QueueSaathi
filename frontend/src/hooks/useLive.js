import { useEffect, useRef, useState } from 'react';
import { io } from 'socket.io-client';

const POLL_MS = 5000;
const HIDDEN_LIMIT_MS = 2 * 60 * 1000;

/**
 * Calls onChange whenever server data may have changed, and reports the connection state.
 *
 * Socket events only say that something changed. The REST API stays the single source of truth,
 * so a missed event costs nothing: every reconnect refetches, and polling covers the gap.
 */
export function useLive({ token, onChange }) {
  const [status, setStatus] = useState('connecting'); // connecting | live | reconnecting
  const handler = useRef(onChange);
  handler.current = onChange;

  useEffect(() => {
    if (!token) return undefined;
    const refresh = () => handler.current();
    let live = false;
    let retryTimer;
    let hiddenTimer;
    refresh(); // load straight away, without waiting for the socket

    // Vercel closes a connection when its function reaches the time limit. Socket.IO reconnects
    // by itself, possibly to another function.
    const socket = io({
      path: '/api/socket.io',
      transports: ['websocket'], // long-polling does not work on Vercel Functions
      auth: { token },
      reconnectionDelay: 500,
      reconnectionDelayMax: 5000,
    });

    socket.on('connect', () => {
      live = true;
      setStatus('live');
      refresh();
    });
    socket.onAny((event) => handler.current(event));
    socket.on('disconnect', (reason) => {
      live = false;
      setStatus('reconnecting');
      // Socket.IO does not retry by itself when the server closed the socket on purpose.
      if (reason === 'io server disconnect') retryTimer = setTimeout(() => socket.connect(), 1000);
    });
    socket.on('connect_error', () => {
      setStatus('reconnecting');
      if (!socket.active) retryTimer = setTimeout(() => socket.connect(), 3000);
    });

    const poll = setInterval(() => {
      if (!live && document.visibilityState === 'visible') refresh();
    }, POLL_MS);

    // A forgotten background tab should not keep a function running all day.
    const onVisibility = () => {
      clearTimeout(hiddenTimer);
      if (document.visibilityState === 'visible') {
        refresh();
        socket.connect();
      } else {
        hiddenTimer = setTimeout(() => socket.disconnect(), HIDDEN_LIMIT_MS);
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      clearInterval(poll);
      clearTimeout(retryTimer);
      clearTimeout(hiddenTimer);
      document.removeEventListener('visibilitychange', onVisibility);
      socket.off();
      socket.disconnect();
    };
  }, [token]);

  return status;
}
