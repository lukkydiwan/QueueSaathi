import { useEffect, useState, useCallback } from 'react';
import { io } from 'socket.io-client';
import axios from 'axios';
import { useAuth } from '../context/AuthContext.jsx';

const API = '/api/queue';

export function useQueue(clinicId, doctorId) {
  const { staff } = useAuth();
  const [tokens, setTokens] = useState([]);
  const [loading, setLoading] = useState(true);

  const headers = { Authorization: `Bearer ${staff?.token}` };

  const fetchQueue = useCallback(async () => {
    const { data } = await axios.get(`${API}/${clinicId}/${doctorId}`, { headers });
    setTokens(data.tokens);
    setLoading(false);
  }, [clinicId, doctorId]);

  useEffect(() => {
    fetchQueue();

    const socket = io({ transports: ['websocket'] });
    socket.emit('join:doctor', { clinicId, doctorId });

    socket.on('token:new', (t) => {
      setTokens((prev) => [...prev, t].sort((a, b) => a.tokenNumber - b.tokenNumber));
    });
    socket.on('token:called', (t) => {
      setTokens((prev) => prev.filter((x) => x._id !== t._id));
    });
    socket.on('token:completed', (t) => {
      setTokens((prev) => prev.filter((x) => x._id !== t._id));
    });
    socket.on('token:skipped', (t) => {
      setTokens((prev) => prev.filter((x) => x._id !== t._id));
    });
    socket.on('token:held', (t) => {
      setTokens((prev) => {
        const exists = prev.find((x) => x._id === t._id);
        if (exists) return prev.map((x) => (x._id === t._id ? t : x));
        return [...prev, t].sort((a, b) => a.tokenNumber - b.tokenNumber);
      });
    });
    socket.on('token:unhold', (t) => {
      setTokens((prev) => prev.map((x) => (x._id === t._id ? t : x)));
    });
    socket.on('doctor:available', fetchQueue);
    socket.on('token:payment_updated', (t) => {
      setTokens((prev) => prev.map((x) => (x._id === t._id ? t : x)));
    });

    return () => socket.disconnect();
  }, [clinicId, doctorId]);

  async function callNext() {
    const { data } = await axios.post(`${API}/${clinicId}/${doctorId}/next`, {}, { headers });
    return data.token;
  }

  async function complete(tokenId) {
    await axios.patch(`${API}/token/${tokenId}/complete`, {}, { headers });
    setTokens((prev) => prev.filter((x) => x._id !== tokenId));
  }

  async function skip(tokenId) {
    await axios.patch(`${API}/token/${tokenId}/skip`, {}, { headers });
    setTokens((prev) => prev.filter((x) => x._id !== tokenId));
  }

  async function setBreak(breakFrom, breakUntil) {
    await axios.post(`${API}/${clinicId}/${doctorId}/break`, { breakFrom, breakUntil }, { headers });
  }

  async function endBreak() {
    await axios.post(`${API}/${clinicId}/${doctorId}/available`, {}, { headers });
  }

  async function hold(tokenId) {
    const { data } = await axios.patch(`${API}/token/${tokenId}/hold`, {}, { headers });
    setTokens((prev) => {
      const exists = prev.find((x) => x._id === tokenId);
      if (exists) return prev.map((x) => (x._id === tokenId ? data.token : x));
      return [...prev, data.token].sort((a, b) => a.tokenNumber - b.tokenNumber);
    });
  }

  async function unhold(tokenId) {
    const { data } = await axios.patch(`${API}/token/${tokenId}/unhold`, {}, { headers });
    setTokens((prev) => prev.map((x) => (x._id === tokenId ? data.token : x)));
  }

  async function markPaid(tokenId) {
    const { data } = await axios.patch(`${API}/token/${tokenId}/paid`, {}, { headers });
    setTokens((prev) => prev.map((x) => (x._id === tokenId ? data.token : x)));
  }

  return { tokens, loading, callNext, complete, skip, hold, unhold, setBreak, endBreak, markPaid, refresh: fetchQueue };
}
