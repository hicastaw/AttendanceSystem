import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { getToken, setToken, onUnauthorized, apiGet, postJson } from './api/client.js';
import { Alert, Button, LinearProgress } from '@mui/material';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [role, setRole] = useState(() => getToken() ? null : '');
  const [error, setError] = useState('');
  const clear = useCallback(() => {
    setToken('');
    setRole('');
  }, []);

  useEffect(() => onUnauthorized(clear), [clear]);
  useEffect(() => {
    if (role !== null) return;
    let active = true;
    apiGet('/auth/session').then(({ data }) => {
      if (active) setRole(data.role);
    }).catch(err => { if (active) setError(err.message); });
    return () => { active = false; };
  }, [role]);

  function login({ token, role }) {
    setToken(token);
    setRole(role);
  }
  function logout() {
    postJson('/auth/logout', {}).catch(() => {});
    clear();
  }

  if (role === null) return error
    ? <Alert severity="error" action={<Button onClick={clear}>Đăng nhập lại</Button>}>{error}</Alert>
    : <LinearProgress />;
  return (
    <AuthContext.Provider value={{ pending: role === 'pending', isAdmin: role === 'admin', isLoggedIn: Boolean(role), login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
