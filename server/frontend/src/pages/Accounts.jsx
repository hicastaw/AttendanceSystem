import { useState } from 'react';
import Papa from 'papaparse';
import {
  Alert, Autocomplete, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle,
  LinearProgress, Paper, Stack, TextField, Typography,
} from '@mui/material';
import { apiGet, patchJson, postJson } from '../api/client.js';
import useApi from '../hooks/useApi.js';
import { ErrorAlert } from '../components/common.jsx';

const path = '/auth/accounts';

async function readRows(file) {
  if (file.size > 512 * 1024) throw Error('Tệp vượt quá 512 KB.');
  const text = await file.text();
  if (file.name.toLowerCase().endsWith('.json')) {
    try { return JSON.parse(text); }
    catch { throw Error('Tệp JSON không hợp lệ.'); }
  }
  const csv = Papa.parse(text, { header: true, skipEmptyLines: 'greedy' });
  if (csv.errors.length || csv.meta.fields?.join(',') !== 'full_name,email,password')
    throw Error('CSV cần đúng ba cột full_name,email,password.');
  return csv.data;
}

export default function Accounts() {
  const { data, loading, error, reload } = useApi(() => apiGet(path));
  const profiles = useApi(() => apiGet('/users'));
  const [query, setQuery] = useState('');
  const [dialog, setDialog] = useState(null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const accounts = data?.data || [];
  const filtered = accounts.filter(row =>
    (row.full_name + ' ' + row.email).toLowerCase().includes(query.trim().toLowerCase()));

  async function preview(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    setNotice(null);
    try {
      const rows = await readRows(file);
      const seen = new Set(accounts.map(row => row.email));
      if (!Array.isArray(rows) || !rows.length || rows.length > 100)
        throw Error('Chọn từ 1 đến 100 tài khoản.');
      rows.forEach((row, i) => {
        if (typeof row?.email !== 'string' || typeof row?.full_name !== 'string')
          throw Error('Thiếu tên hoặc email tại mục ' + (i + 1));
        const key = row.email.trim().toLowerCase();
        if (seen.has(key)) throw Error('Trùng email tại mục ' + (i + 1));
        seen.add(key);
      });
      setDialog({ title: 'Nhập ' + rows.length + ' tài khoản chỉ xem', rows });
    } catch (err) { setNotice({ severity: 'error', message: err.message }); }
  }

  function close() {
    setDialog(null);
    setPassword('');
  }

  async function save(e) {
    e.preventDefault();
    setBusy(true);
    try {
      if (dialog.rows) await postJson(path, { rows: dialog.rows });
      else if (dialog.link) await patchJson(path + '/profile', { email: dialog.email, user_id: dialog.user_id, auto_link: dialog.auto });
      else await patchJson(path, { email: dialog.email, ...(dialog.reset ? { password } : { enabled: dialog.enabled }) });
      setNotice({ severity: 'success', message: dialog.rows ? 'Đã nhập ' + dialog.rows.length + ' tài khoản.' : 'Đã cập nhật tài khoản.' });
      close();
      reload();
    } catch (err) { setDialog({ ...dialog, error: err.message }); }
    finally { setBusy(false); }
  }

  return <Stack spacing={2}>
    <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" spacing={2}>
      <Box>
        <Typography variant="h6">Tài khoản thành viên ({accounts.length})</Typography>
        <Typography variant="body2" color="text.secondary">Tài khoản tự liên kết với hồ sơ có cùng email. Liên kết thủ công được ưu tiên.</Typography>
      </Box>
      <Button component="label" variant="contained" disabled={loading || !!error}>
        Nhập tài khoản
        <input hidden type="file" accept=".csv,.json" onChange={preview} />
      </Button>
    </Stack>
    <Typography variant="body2">Chọn tệp JSON đã băm hoặc CSV UTF-8 gồm full_name,email,password. Mật khẩu dài 10–256 ký tự.</Typography>
    <ErrorAlert message={error} onRetry={reload} />
    <ErrorAlert message={profiles.error} onRetry={profiles.reload} />
    {notice && <Alert severity={notice.severity} onClose={() => setNotice(null)}>{notice.message}</Alert>}
    <TextField size="small" label="Tìm tên hoặc email" value={query} onChange={e => setQuery(e.target.value)} />
    {loading && <LinearProgress />}
    <Paper variant="outlined">
      {!loading && !filtered.length && <Typography sx={{ p: 3 }}>Không có tài khoản phù hợp.</Typography>}
      {filtered.map(row => <Stack key={row.email} direction={{ xs: 'column', md: 'row' }} spacing={1}
        sx={{ p: 2, alignItems: { xs: 'start', md: 'center' }, '& + &': { borderTop: 1, borderColor: 'divider' } }}>
        <Box sx={{ flex: 1, overflowWrap: 'anywhere' }}>
          <Typography fontWeight={500}>{row.full_name}</Typography>
          <Typography variant="body2" color="text.secondary">{row.email}</Typography>
          <Typography variant="caption" color={row.must_change ? 'warning.main' : 'text.secondary'}>
            {row.must_change ? 'Chưa đổi mật khẩu' : 'Đã đổi mật khẩu'} · {row.user_code || 'Chưa liên kết'} · {row.auto_link ? 'Theo email' : 'Thủ công'}
          </Typography>
        </Box>
        <Button disabled={!profiles.data || !!profiles.error}
          onClick={() => setDialog({ title: 'Liên kết hồ sơ', email: row.email, link: true, manual: !row.auto_link, user_id: row.user_id, original: row.user_id })}>
          Liên kết hồ sơ
        </Button>
        <Chip size="small" color={row.enabled ? 'success' : 'default'} label={row.enabled ? 'Hoạt động' : 'Đã khóa'} />
        <Button onClick={() => setDialog({ title: 'Đặt lại mật khẩu', email: row.email, reset: true })}>Đặt lại mật khẩu</Button>
        <Button color={row.enabled ? 'warning' : 'primary'} onClick={() => setDialog({
          title: row.enabled ? 'Khóa tài khoản' : 'Mở khóa tài khoản', email: row.email, enabled: !row.enabled,
        })}>{row.enabled ? 'Khóa' : 'Mở khóa'}</Button>
      </Stack>)}
    </Paper>
    {dialog && <Dialog open onClose={busy ? undefined : close} fullWidth maxWidth="sm">
      <Box component="form" onSubmit={save}>
        <DialogTitle>{dialog.title}</DialogTitle>
        <DialogContent dividers sx={{ maxHeight: '55vh', overflowWrap: 'anywhere' }}>
          {dialog.rows ? dialog.rows.map(row => <Typography key={row.email} variant="body2" sx={{ py: 0.5 }}>
            {row.full_name} · {row.email}
          </Typography>) : <>
            <Typography>{dialog.email}</Typography>
            <Typography variant="body2">Các phiên đăng nhập hiện tại sẽ kết thúc.</Typography>
          </>}
          {dialog.link && dialog.manual && <Button sx={{ mt: 1 }}
            onClick={() => setDialog({ ...dialog, auto: !dialog.auto })}>
            {dialog.auto ? 'Giữ chế độ thủ công' : 'Chuyển về liên kết theo email'}
          </Button>}
          {dialog.auto && <Alert severity="info">Sau khi xác nhận, hệ thống chỉ liên kết nếu có một hồ sơ khớp email.</Alert>}
          {dialog.link && !dialog.auto && <Autocomplete sx={{ mt: 3 }}
            options={profiles.data.data.filter(u => u.status === 'active' && !accounts.some(a => a.user_id === u.user_id && a.email !== dialog.email))}
            value={profiles.data.data.find(u => u.user_id === dialog.user_id) || null}
            getOptionLabel={u => u.full_name + ' · ' + u.user_code}
            onChange={(_, u) => setDialog({ ...dialog, user_id: u?.user_id ?? null })}
            renderInput={params => <TextField {...params} label="Hồ sơ điểm danh" helperText="Xóa lựa chọn để gỡ liên kết." />}
          />}
          {dialog.reset && <Alert severity="info" sx={{ mt: 2 }}>Thành viên phải đổi mật khẩu tạm khi đăng nhập lại.</Alert>}
          {dialog.reset && <TextField sx={{ mt: 2 }} fullWidth required type="password" autoComplete="new-password"
            label="Mật khẩu mới (10–256 ký tự)" value={password} onChange={e => setPassword(e.target.value)} />}
          {dialog.error && <Alert severity="error">{dialog.error}</Alert>}
        </DialogContent>
        {busy && <LinearProgress />}
        <DialogActions>
          <Button disabled={busy} onClick={close}>Hủy</Button>
          <Button type="submit" variant="contained" disabled={busy || (dialog.link && !dialog.auto && dialog.original === dialog.user_id) || (dialog.reset && (password.length < 10 || password.length > 256))}>Xác nhận</Button>
        </DialogActions>
      </Box>
    </Dialog>}
  </Stack>;
}
