import { createContext, useCallback, useContext, useState } from 'react';

const KEY = 'qs_staff';
const AuthContext = createContext(null);

function readSaved() {
  try {
    return JSON.parse(localStorage.getItem(KEY));
  } catch {
    return null;
  }
}

/** Doctors have one queue. Admin and reception manage them all. */
export const homeFor = (staff) => (staff.role === 'doctor' ? '/dashboard' : '/admin');

export function AuthProvider({ children }) {
  const [staff, setStaff] = useState(readSaved);

  const login = useCallback((data) => {
    localStorage.setItem(KEY, JSON.stringify(data));
    setStaff(data);
  }, []);
  const logout = useCallback(() => {
    localStorage.removeItem(KEY);
    setStaff(null);
  }, []);

  return <AuthContext.Provider value={{ staff, login, logout }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
