import { useState, useCallback } from 'react';
import axios from 'axios';
import { useAuth } from '../context/AuthContext.jsx';
import { useLive } from './useLive.js';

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

  const liveStatus = useLive({
    token: staff?.token,
    join: ['join:doctor', { clinicId, doctorId }],
    onChange: fetchQueue,
  });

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

  return { liveStatus, tokens, loading, callNext, complete, skip, hold, unhold, setBreak, endBreak, markPaid, refresh: fetchQueue };
}
