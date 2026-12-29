import axios from 'axios';

const OFFLINE = 'Can’t reach the server. Check your connection and try again.';

export const errorMessage = (err) => err.response?.data?.error ?? OFFLINE;
export const isSignedOut = (err) => err.response?.status === 401 || err.response?.status === 410;

export const api = axios.create({ baseURL: '/api', timeout: 20_000 });

export const withToken = (token) => ({ headers: { Authorization: `Bearer ${token}` } });
