import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import CircularProgress from '@mui/material/CircularProgress';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { postJson } from '../api/client.js';
import { useAuth } from '../auth.jsx';

import { Tab, Tabs } from '@mui/material';

export default function Login() {
  const [admin, setAdmin] = useState(false);
  const [email, setEmail] = useState('');
  const { isLoggedIn, login } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (isLoggedIn) return <Navigate to="/" replace />;

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const data = await postJson(admin ? '/auth/login' : '/auth/member', admin ? { password } : { email, password });
      login(data.data);
      navigate('/', { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', p: 2 }}>
      <Card sx={{ width: '100%', maxWidth: 400 }}>
        <CardContent sx={{ p: 4 }}>
          <Typography variant="h5" component="h1" sx={{ fontWeight: 500 }}>Lab Access</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, mb: 3 }}>
            Hệ thống điểm danh phòng lab
          </Typography>
          <Tabs value={Number(admin)} variant="fullWidth" aria-label="Vai trò" sx={{ mb: 3 }}
            onChange={(_, tab) => { setAdmin(Boolean(tab)); setPassword(''); setError(''); }}>
            <Tab label="Thành viên" disabled={submitting} />
            <Tab label="Quản trị" disabled={submitting} />
          </Tabs>
          <Box key={String(admin)} component="form" onSubmit={handleSubmit}>
            {!admin && <TextField label="Email" type="email" autoComplete="username" required fullWidth
              sx={{ mb: 2 }} autoFocus value={email} onChange={e => setEmail(e.target.value)} />}
            <TextField
              label={admin ? 'Mật khẩu quản trị' : 'Mật khẩu'}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus={admin}
              required
              fullWidth
              autoComplete="current-password"
              error={Boolean(error)}
            />
            {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
            <Button
              type="submit"
              variant="contained"
              size="large"
              fullWidth
              disabled={submitting || !password}
              startIcon={submitting ? <CircularProgress size={18} color="inherit" /> : null}
              sx={{ mt: 3 }}
            >
              {submitting ? 'Đang đăng nhập…' : 'Đăng nhập'}
            </Button>
          </Box>
        </CardContent>
      </Card>
    </Box>
  );
}
