import { useCallback, useMemo, useRef, useState } from 'react';
import { api, errorMessage, isSignedOut, withToken } from '../lib/api.js';
import { coalesce } from '../lib/coalesce.js';

/** The visitor's simulated WhatsApp chat. Its state lives on the server. */
export function useChat({ token, onEnded }) {
  const [chat, setChat] = useState(null); // null until the first load
  const [loadError, setLoadError] = useState(null);
  const [sendError, setSendError] = useState(null);
  const [pending, setPending] = useState(null); // text shown while it is being sent
  const [busy, setBusy] = useState(false);
  const ended = useRef(onEnded);
  ended.current = onEnded;

  const refresh = useMemo(() => coalesce(async () => {
    try {
      const { data } = await api.get('/demo/chat', withToken(token));
      setChat(data);
      setLoadError(null);
    } catch (err) {
      if (isSignedOut(err)) ended.current();
      else setLoadError(errorMessage(err));
    }
  }), [token]);

  /** Resolves to false when the server did not accept the change. */
  const change = useCallback(async (path, body, text = null) => {
    setBusy(true);
    setPending(text);
    setSendError(null);
    try {
      await api.post(path, body, withToken(token));
      await refresh();
      return true;
    } catch (err) {
      if (isSignedOut(err)) ended.current();
      else setSendError(errorMessage(err));
      return false;
    } finally {
      setPending(null);
      setBusy(false);
    }
  }, [refresh, token]);

  return {
    chat,
    loadError,
    sendError,
    pending,
    busy,
    refresh,
    send: (text) => change('/demo/chat', { text }, text),
    pay: () => change('/demo/pay', {}),
  };
}
