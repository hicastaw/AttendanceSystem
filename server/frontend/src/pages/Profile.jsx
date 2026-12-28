import { useState } from 'react';
import { useOutletContext, useSearchParams } from 'react-router-dom';
import { Alert, Button, Box, Chip, Grid, Skeleton, Stack, Typography } from '@mui/material';
import { DataGrid } from '@mui/x-data-grid';
import { apiGet } from '../api/client.js';
import useApi from '../hooks/useApi.js';
import { FaceRegisterDialog } from '../components/MemberDialogs.jsx';
import ActivityCalendar from '../components/ActivityCalendar.jsx';
import MemberRange from '../components/MemberRange.jsx';
import MemberAvatar from '../components/MemberAvatar.jsx';
import { presetRange, toQuery } from '../components/RangePicker.jsx';
import { StatCard, SectionCard, ErrorAlert } from '../components/common.jsx';
import { formatDate, formatDuration } from '../utils/format.js';
import { sessionColumns } from './MemberDetail.jsx';

function summarize(rows) {
  const total = rows.reduce((n, row) => n + row.duration_seconds, 0);
  const days = new Set(rows.filter(row => row.check_in).map(row => row.day)).size;
  return { total, days, average: days ? total / days : 0, missing: rows.filter(row => row.status === 'missing_out').length };
}

function difference(value, previous, unit) {
  const delta = unit ? value - previous : Math.round((value - previous) / 60) * 60;
  if (!delta) return 'Bằng kỳ trước';
  return (delta > 0 ? 'Tăng ' : 'Giảm ') + (unit ? Math.abs(delta) + ' ' + unit : formatDuration(Math.abs(delta))) + ' so với kỳ trước';
}

function Activity({ range, missingOnly, toggle }) {
  const count = range.to.startOf('day').diff(range.from.startOf('day'), 'day') + 1;
  const prior = { from: range.from.subtract(count, 'day'), to: range.from.subtract(1, 'day') };
  const { data, loading, error, reload } = useApi(() => Promise.all([
    apiGet('/me/sessions', toQuery(range)), apiGet('/me/sessions', toQuery(prior)),
  ]), [], { intervalMs: 60000 });
  if (error) return <ErrorAlert message={error} onRetry={reload} />;
  if (loading || !data) return <Skeleton height={320} variant="rounded" />;
  const rows = data[0].data;
  const now = summarize(rows);
  const previous = summarize(data[1].data);
  const visible = missingOnly ? rows.filter(row => row.status === 'missing_out') : rows;
  return <>
    <Typography variant="body2" color="text.secondary">
      {formatDate(range.from)} – {formatDate(range.to)} · So với {formatDate(prior.from)} – {formatDate(prior.to)}
    </Typography>
    <Grid container spacing={2}>
      <Grid size={{ xs: 6, lg: 3 }}><StatCard label="Tổng giờ" value={formatDuration(now.total)}
        caption={difference(now.total, previous.total)} /></Grid>
      <Grid size={{ xs: 6, lg: 3 }}><StatCard label="Số ngày có mặt" value={now.days}
        caption={difference(now.days, previous.days, 'ngày')} /></Grid>
      <Grid size={{ xs: 6, lg: 3 }}><StatCard label="Trung bình mỗi ngày" value={formatDuration(now.average)}
        caption={difference(now.average, previous.average)} /></Grid>
      <Grid size={{ xs: 6, lg: 3 }}><StatCard label="Lượt thiếu ra" value={now.missing}
        caption={difference(now.missing, previous.missing, 'lượt')} color={now.missing ? 'warning.main' : undefined} /></Grid>
    </Grid>
    <Typography variant="body2" color="text.secondary">
      Tổng giờ gồm phiên đang mở. Lịch 365 ngày chỉ cộng giờ của các phiên đủ lượt vào và ra.
    </Typography>
    <ActivityCalendar />
    <SectionCard title="Lịch sử của tôi" action={
      <Chip clickable label={'Thiếu lượt ra · ' + now.missing} aria-pressed={missingOnly}
        variant={missingOnly ? 'filled' : 'outlined'} color={missingOnly ? 'warning' : 'default'} onClick={toggle} />
    }>
      <Box sx={{ minWidth: 0 }}>
        <DataGrid key={String(missingOnly)} autoHeight rows={visible.map((row, id) => ({ ...row, id }))} columns={sessionColumns}
          disableRowSelectionOnClick pageSizeOptions={[10, 25, 50]}
          initialState={{ pagination: { paginationModel: { pageSize: 10 } } }}
          localeText={{ noRowsLabel: missingOnly ? 'Không có lượt thiếu ra trong kỳ' : 'Không có lượt điểm danh trong kỳ' }} />
      </Box>
    </SectionCard>
  </>;
}

export default function Profile() {
  const [registering, setRegistering] = useState(false);
  const [saved, setSaved] = useState(false);
  const profile = useOutletContext();
  const account = profile.data?.data.account;
  const [params, setParams] = useSearchParams();
  const missingOnly = params.get('missing') === '1';
  const [value, setValue] = useState(() => presetRange('month'));
  const range = value.preset ? presetRange(value.preset) : value;
  const query = toQuery(range);
  if (profile.error) return <ErrorAlert message={profile.error} onRetry={profile.reload} />;
  if (!account) return <Skeleton variant="rounded" height={180} />;
  const name = account.profile_name || account.full_name;
  return <Stack spacing={2.5}>
    <Stack direction="row" spacing={2} alignItems="center">
      <MemberAvatar name={name} size={52} />
      <Box>
        <Typography variant="h5" component="h2">{name}</Typography>
        {account.user_code && <Typography color="text.secondary">Mã thành viên · {account.user_code}</Typography>}
      </Box>
    </Stack>
    {saved && <Alert severity="success" onClose={() => setSaved(false)}>
      Đã đăng ký. Thiết bị điểm danh sẽ nhận mẫu ở lần đồng bộ tiếp theo.
    </Alert>}
    {account.enrollment === 'registered' ? <Chip color="success" variant="outlined" sx={{ alignSelf: 'start' }} label="Đã đăng ký khuôn mặt" />
      : account.enrollment === 'blocked' ? <Alert severity="warning">Hồ sơ đang bị khóa hoặc cần kiểm tra liên kết. Vui lòng liên hệ quản trị viên.</Alert>
      : !saved && <Stack direction={{ xs: 'column', sm: 'row' }} gap={2} alignItems={{ sm: 'center' }}>
          <Typography sx={{ flexGrow: 1 }} color="text.secondary">
            {account.user_code ? 'Bạn chưa đăng ký khuôn mặt.' : 'Hồ sơ điểm danh sẽ được tạo khi bạn lưu khuôn mặt thành công.'}
          </Typography>
          <Button variant="contained" onClick={() => setRegistering(true)}>Đăng ký khuôn mặt</Button>
        </Stack>}
    <FaceRegisterDialog self open={registering} member={{ ...account, full_name: name }}
      onClose={() => setRegistering(false)} onSaved={() => { setRegistering(false); setSaved(true); profile.reload(true); }} />
    {account.user_code && <>
      <MemberRange personal value={range} onChange={setValue} />
      <Activity key={account.user_code + query.from + query.to} range={range}
        missingOnly={missingOnly} toggle={() => setParams(missingOnly ? {} : { missing: '1' }, { replace: true })} />
    </>}
  </Stack>;
}
