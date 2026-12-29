import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, homeFor, useAuth } from './context/AuthContext.jsx';
import AdminDashboard from './pages/AdminDashboard.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Demo from './pages/Demo.jsx';
import Landing from './pages/Landing.jsx';
import Login from './pages/Login.jsx';
import NotFound from './pages/NotFound.jsx';

/** Shows a staff page only to the role it is for. */
function StaffRoute({ path, children }) {
  const { staff } = useAuth();
  if (!staff) return <Navigate to="/login" replace />;
  return homeFor(staff) === path ? children : <Navigate to={homeFor(staff)} replace />;
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/demo" element={<Demo />} />
        <Route path="/login" element={<Login />} />
        <Route path="/dashboard" element={<StaffRoute path="/dashboard"><Dashboard /></StaffRoute>} />
        <Route path="/admin" element={<StaffRoute path="/admin"><AdminDashboard /></StaffRoute>} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </AuthProvider>
  );
}
