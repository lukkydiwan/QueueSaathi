import { createContext, useContext, useState } from 'react';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [staff, setStaff] = useState(() => {
    try { return JSON.parse(localStorage.getItem('qs_staff')); } catch { return null; }
  });

  function login(data) {
    localStorage.setItem('qs_staff', JSON.stringify(data));
    setStaff(data);
  }

  function logout() {
    localStorage.removeItem('qs_staff');
    setStaff(null);
  }

  return (
    <AuthContext.Provider value={{ staff, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
