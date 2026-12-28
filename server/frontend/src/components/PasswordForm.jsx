import { useState } from 'react';
import { Alert, Box, Button, Card, Stack, TextField, Typography } from '@mui/material';
import { useAuth } from '../auth.jsx';
import { postJson } from '../api/client.js';

export default function PasswordForm({ first = false }) {
  const { login, logout } = useAuth();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const { current, password, confirm } = Object.fromEntries(new FormData(form));
    if (password !== confirm) {
      setNotice({ severity: 'error', text: 'Hai mật khẩu mới chưa khớp.' });
      return;
    }
    setBusy(true);
    try {
      const { data } = await postJson('/auth/password', { current, password });
      form.reset();
      login(data);
      setNotice({ severity: 'success', text: 'Đã đổi mật khẩu và đăng xuất các phiên khác.' });
    } catch (err) {
      setNotice({ severity: 'error', text: err.message });
    } finally { setBusy(false); }
  }

  const form = <Stack component="form" onSubmit={submit} spacing={2.5}>
    <Box>
      <Typography variant={first ? 'h5' : 'h6'}>{first ? 'Tạo mật khẩu riêng' : 'Đổi mật khẩu'}</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
        {first ? 'Thay mật khẩu tạm để tiếp tục vào Lab Access.' : 'Các phiên khác sẽ tự đăng xuất.'}
      </Typography>
    </Box>
    {!first && <TextField name="current" label="Mật khẩu hiện tại" type="password" autoComplete="current-password" required />}
    <TextField name="password" label="Mật khẩu mới" required type="password" autoComplete="new-password"
      helperText="Từ 10 đến 256 ký tự, khác mật khẩu hiện tại." slotProps={{ htmlInput: { minLength: 10, maxLength: 256 } }} />
    <TextField name="confirm" label="Xác nhận mật khẩu mới" required type="password" autoComplete="new-password" />
    {notice && <Alert severity={notice.severity}>{notice.text}</Alert>}
    <Button type="submit" variant="contained" disabled={busy}>{first ? 'Lưu và tiếp tục' : 'Lưu mật khẩu'}</Button>
    {first && <Button onClick={logout} disabled={busy}>Đăng xuất</Button>}
  </Stack>;
  return first ? <Box sx={{ display: 'grid', minHeight: '100vh', placeItems: 'center', p: 2 }}>
    <Card sx={{ p: 4, width: '100%', maxWidth: 440 }}>{form}</Card>
  </Box> : form;
}
