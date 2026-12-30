import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { Alert, Button, Chip, Paper, Stack, Typography } from '@mui/material';
import Camera from '@mui/icons-material/PhotoCameraOutlined';
import { FaceRegisterDialog } from './MemberDialogs.jsx';

export default function FaceEnrollment({ overview = false }) {
  const profile = useOutletContext();
  const account = profile.data?.data.account;
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  if (!account || profile.error) return null;
  if (saved) return <Alert severity="success" onClose={() => setSaved(false)}>
    Đã đăng ký khuôn mặt. Thiết bị điểm danh sẽ nhận mẫu ở lần đồng bộ tiếp theo.
  </Alert>;
  if (account.enrollment === 'registered') return overview ? null :
    <Chip color="success" variant="outlined" sx={{ alignSelf: 'start' }} label="Đã đăng ký khuôn mặt" />;
  if (account.enrollment === 'blocked') return <Alert severity="warning">
    Chưa thể đăng ký khuôn mặt. Vui lòng liên hệ quản trị viên để kiểm tra trạng thái và liên kết hồ sơ.
  </Alert>;
  if (!['new', 'ready'].includes(account.enrollment)) return <Alert severity="warning" action={
    <Button color="inherit" onClick={() => profile.reload()}>Thử lại</Button>
  }>Chưa xác định được trạng thái đăng ký khuôn mặt.</Alert>;

  return <Paper variant="outlined" sx={{ p: 2 }}>
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems={{ sm: 'center' }}>
      <Stack sx={{ flexGrow: 1 }}>
        <Typography variant="subtitle1" fontWeight={600}>Bạn chưa đăng ký khuôn mặt</Typography>
        <Typography variant="body2" color="text.secondary">
          {account.enrollment === 'new' ? 'Chụp và lưu ảnh để tự tạo hồ sơ điểm danh.' :
            'Dùng camera trên điện thoại hoặc máy tính để đăng ký điểm danh tại lab.'}
        </Typography>
      </Stack>
      <Button variant="contained" startIcon={<Camera />} onClick={() => setOpen(true)}>Đăng ký khuôn mặt</Button>
    </Stack>
    <FaceRegisterDialog self open={open} member={{ ...account, full_name: account.profile_name || account.full_name }}
      onClose={() => setOpen(false)} onSaved={() => {
        setOpen(false);
        setSaved(true);
        profile.reload(true);
      }} />
  </Paper>;
}
