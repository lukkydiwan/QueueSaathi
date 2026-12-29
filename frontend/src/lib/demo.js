import { api, withToken } from './api.js';

// Kept in localStorage, so refreshing or reopening the page continues the same demo.
const KEY = 'qs_demo';

export function readDemo() {
  try {
    return JSON.parse(localStorage.getItem(KEY));
  } catch {
    return null;
  }
}

function save(demo) {
  localStorage.setItem(KEY, JSON.stringify(demo));
  return demo;
}

export const forgetDemo = () => localStorage.removeItem(KEY);
export const createDemo = async () => save((await api.post('/demo')).data);
export const resetDemo = async (demo) => save((await api.post('/demo/reset', {}, withToken(demo.visitorToken))).data);
