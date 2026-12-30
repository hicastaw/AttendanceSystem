import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Alert, Button, Paper, Stack, Typography } from '@mui/material';
import Camera from '@mui/icons-material/PhotoCameraOutlined';
import { FaceRegisterDialog } from './MemberDialogs.jsx';

export default function FaceEnrollment({ overview = false }) {
  const profile = useOutletContext();
  const account = profile.data?.data.account;
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState('');
  const updating = account?.enrollment === 'registered';
  if (!account || profile.error) return null;

  if (account.enrollment === 'blocked') return <Alert severity="warning">
    Chưa thể đăng ký khuôn mặt. Vui lòng liên hệ quản trị viên để kiểm tra trạng thái và liên kết hồ sơ.
  </Alert>;
  if (!['new', 'ready', 'registered'].includes(account.enrollment)) return <Alert severity="warning" action={
    <Button color="inherit" onClick={() => profile.reload()}>Thử lại</Button>
  }>Chưa xác định được trạng thái đăng ký khuôn mặt.</Alert>;

  const description = {
    new: 'Chụp và lưu ảnh để tự tạo hồ sơ điểm danh.',
    ready: 'Dùng camera trên điện thoại hoặc máy tính để đăng ký điểm danh tại lab.',
    registered: 'Bạn có thể chụp lại để thay mẫu điểm danh.',
  }[account.enrollment];

  return <>
    {saved && <Alert severity="success" onClose={() => setSaved('')}>
      {saved} Thiết bị điểm danh sẽ nhận mẫu ở lần đồng bộ tiếp theo.
    </Alert>}
    <Paper variant="outlined" sx={{ p: 2 }}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }}>
        <Stack sx={{ flexGrow: 1 }}>
          <Typography variant="subtitle1" fontWeight={600}>
            {updating ? 'Đã đăng ký khuôn mặt' : 'Bạn chưa đăng ký khuôn mặt'}
          </Typography>
          {(!overview || !updating) && <Typography variant="body2" color="text.secondary">
            {description}
          </Typography>}
        </Stack>
        <Button variant={updating && overview ? 'outlined' : 'contained'} startIcon={<Camera />} onClick={() => setOpen(true)}>
          {updating ? 'Cập nhật khuôn mặt' : 'Đăng ký khuôn mặt'}
        </Button>
      </Stack>
    </Paper>
    <FaceRegisterDialog self updating={updating} open={open} member={{ ...account, full_name: account.profile_name || account.full_name }}
      onClose={() => setOpen(false)} onSaved={() => {
        setOpen(false);
        setSaved(updating ? 'Đã cập nhật khuôn mặt.' : 'Đã đăng ký khuôn mặt.');
        profile.reload(true);
      }} />
  </>;
}
