import { useState } from 'react';
import { Box, Button, Dialog, DialogContent, Divider, IconButton, ListItemIcon, Menu, MenuItem, Typography } from '@mui/material';
import { useColorScheme } from '@mui/material/styles';
import { Link } from 'react-router-dom';
import Face from '@mui/icons-material/FaceOutlined';
import Account from '@mui/icons-material/AccountCircleOutlined';
import Lock from '@mui/icons-material/LockOutlined';
import Contrast from '@mui/icons-material/Contrast';
import Logout from '@mui/icons-material/Logout';
import { useAuth } from '../auth.jsx';
import MemberAvatar from './MemberAvatar.jsx';
import PasswordForm from './PasswordForm.jsx';

export default function MemberMenu({ account }) {
  const { logout } = useAuth();
  const { mode, systemMode, setMode } = useColorScheme();
  const dark = (mode === 'system' ? systemMode : mode) === 'dark';
  const [anchor, setAnchor] = useState(null);
  const [dialog, setDialog] = useState('');
  const name = account?.profile_name || account?.full_name || 'Thành viên';
  function open(view) {
    setAnchor(null);
    setDialog(view);
  }
  return <>
    <IconButton aria-label="Menu tài khoản" aria-haspopup="menu" aria-expanded={Boolean(anchor)}
      onClick={event => setAnchor(event.currentTarget)}>
      <MemberAvatar name={name} size={36} />
    </IconButton>
    <Menu anchorEl={anchor} open={Boolean(anchor)} onClose={() => setAnchor(null)}
      anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }} transformOrigin={{ horizontal: 'right', vertical: 'top' }}>
      <Box sx={{ px: 2, py: 1, width: 260 }}>
        <Typography fontWeight={500} noWrap>{name}</Typography>
        <Typography variant="body2" color="text.secondary">Thành viên</Typography>
      </Box>
      <Divider />
      <MenuItem onClick={() => open('info')}><ListItemIcon><Account /></ListItemIcon>Thông tin tài khoản</MenuItem>
      <MenuItem component={Link} to="/me" onClick={() => setAnchor(null)}>
        <ListItemIcon><Face /></ListItemIcon>Khuôn mặt điểm danh
      </MenuItem>
      <MenuItem onClick={() => open('password')}><ListItemIcon><Lock /></ListItemIcon>Đổi mật khẩu</MenuItem>
      <MenuItem onClick={() => { setMode(dark ? 'light' : 'dark'); setAnchor(null); }}>
        <ListItemIcon><Contrast /></ListItemIcon>Chuyển sang giao diện {dark ? 'sáng' : 'tối'}
      </MenuItem>
      <Divider />
      <MenuItem onClick={logout}><ListItemIcon><Logout /></ListItemIcon>Đăng xuất</MenuItem>
    </Menu>
    <Dialog open={!!dialog} onClose={() => setDialog('')} fullWidth maxWidth="xs" aria-label={dialog === 'password' ? 'Đổi mật khẩu' : 'Thông tin tài khoản'}>
      <DialogContent sx={{ overflowWrap: 'anywhere' }}>
        {dialog === 'password' ? <PasswordForm /> : <>
          <Typography variant="h6" gutterBottom>Thông tin tài khoản</Typography>
          <Typography>{account?.full_name}</Typography>
          <Typography color="text.secondary">{account?.email}</Typography>
          <Typography sx={{ mt: 2 }}>Mã thành viên · {account?.user_code || 'Chưa liên kết'}</Typography>
        </>}
        <Button fullWidth sx={{ mt: 2 }} onClick={() => setDialog('')}>Đóng</Button>
      </DialogContent>
    </Dialog>
  </>;
}
