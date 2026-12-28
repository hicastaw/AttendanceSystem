import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './auth.jsx';
import AppShell from './components/AppShell.jsx';
import Login from './pages/Login.jsx';
import Overview from './pages/Overview.jsx';
import Leaderboard from './pages/Leaderboard.jsx';
import Stats from './pages/Stats.jsx';
import History from './pages/History.jsx';
import Members from './pages/Members.jsx';
import MemberDetail from './pages/MemberDetail.jsx';

import Accounts from './pages/Accounts.jsx';

import PasswordForm from './components/PasswordForm.jsx';
import Profile from './pages/Profile.jsx';

function RequireAuth({ children }) {
  const { isLoggedIn } = useAuth();
  return isLoggedIn ? children : <Navigate to="/login" replace />;
}

export default function App() {
  const { isAdmin, pending } = useAuth();
  if (pending) return <PasswordForm first />;
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<RequireAuth><AppShell /></RequireAuth>}>
        <Route path="/" element={<Overview />} />
        {!isAdmin && <Route path="/me" element={<Profile />} />}
        <Route path="/leaderboard" element={<Leaderboard />} />
        {isAdmin && <Route path="/stats" element={<Stats />} />}
        {isAdmin && <Route path="/history" element={<History />} />}
        {isAdmin && <Route path="/accounts" element={<Accounts />} />}
        {isAdmin && <Route path="/members" element={<Members />} />}
        {isAdmin && <Route path="/members/:code" element={<MemberDetail />} />}
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
