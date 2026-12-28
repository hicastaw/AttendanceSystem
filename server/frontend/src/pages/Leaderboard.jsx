import { useEffect, useState } from 'react';
import { Link as RouterLink, useSearchParams, useOutletContext } from 'react-router-dom';
import dayjs from 'dayjs';
import {
  Box,
  Button,
  Card,
  Chip,
  Collapse,
  InputAdornment,
  LinearProgress,
  Link,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from '@mui/material';
import Trophy from '@mui/icons-material/EmojiEventsRounded';
import Search from '@mui/icons-material/Search';
import ArrowUp from '@mui/icons-material/ArrowUpwardRounded';
import ArrowDown from '@mui/icons-material/ArrowDownwardRounded';
import { apiGet } from '../api/client.js';
import useApi from '../hooks/useApi.js';
import { EmptyState, ErrorAlert } from '../components/common.jsx';
import MemberAvatar from '../components/MemberAvatar.jsx';
import RangePicker, { presetRange, toQuery } from '../components/RangePicker.jsx';
import { formatDate, formatDuration } from '../utils/format.js';

import { useAuth } from '../auth.jsx';

const memberPath = (row) => '/members/' + encodeURIComponent(row.user_code);
const interval = (range) => formatDate(range.from) + ' – ' + formatDate(range.to);
const normalize = (text) =>
  text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
const presets = ['today', 'week', 'month', 'last30'];

function Podium({ leaders, range }) {
  const { isAdmin } = useAuth();
  const colors = ['#ffda78', '#c9e5ff', '#ffbfa0'];
  return (
    <Box
      component="section"
      aria-label="Dẫn đầu về giờ có mặt"
      sx={{
        position: 'relative',
        overflow: 'hidden',
        color: 'white',
        borderRadius: 2,
        pt: 2.5,
        background: 'radial-gradient(ellipse at 50% 120%, #255b99 0%, #113560 52%, #0c2444 100%)',
        '&::before': {
          content: '""',
          position: 'absolute',
          inset: 0,
          pointerEvents: 'none',
          background:
            'repeating-radial-gradient(circle at 50% 128%, transparent 0 51px, #90caff18 52px, transparent 53px)',
        },
      }}
    >
      <Stack alignItems="center" spacing={0.25}>
        <Typography component="h2" variant="h6" fontWeight={700}>
          Dẫn đầu YIRLoDT
        </Typography>
        <Typography variant="body2" color="#c5dcf8">
          {interval(range)}
        </Typography>
      </Stack>
      <Stack
        direction="row"
        justifyContent="center"
        alignItems="end"
        gap={{ xs: 0.5, sm: 1.5 }}
        sx={{ position: 'relative', maxWidth: 800, mx: 'auto', px: 1, mt: 2 }}
      >
        {leaders.map((row, index) => {
          const color = colors[row.rank - 1];
          return (
            <Box
              component={isAdmin ? RouterLink : 'div'}
              key={row.user_code}
              to={isAdmin ? memberPath(row) : undefined}
              sx={{
                order: leaders.length === 3 ? [1, 0, 2][index] : index,
                flex: '1 1 0',
                maxWidth: 245,
                textAlign: 'center',
                color: 'inherit',
                textDecoration: 'none',
                minWidth: 0,
                '&:hover .name': { textDecoration: isAdmin ? 'underline' : 'none' },
              }}
            >
              <Box
                sx={{
                  width: 'fit-content',
                  mx: 'auto',
                  mb: 1,
                  position: 'relative',
                  borderRadius: '50%',
                  p: '3px',
                  border: '2px solid',
                  borderColor: color,
                  bgcolor: '#102e52',
                }}
              >
                <MemberAvatar name={row.full_name} size={row.rank === 1 ? 58 : 46} />
                {row.rank === 1 && (
                  <Trophy
                    sx={{
                      position: 'absolute',
                      bottom: -4,
                      right: -10,
                      color,
                      bgcolor: '#102e52',
                      borderRadius: '50%',
                      p: 0.35,
                      fontSize: 28,
                    }}
                  />
                )}
              </Box>
              <Typography
                className="name"
                title={row.full_name}
                fontSize={{ xs: 13, sm: 17 }}
                fontWeight={600}
                sx={{ overflowWrap: 'anywhere' }}
              >
                {row.full_name}
              </Typography>
              <Typography fontSize={{ xs: 12, sm: 15 }} sx={{ color, mb: 1.5 }}>
                {formatDuration(row.seconds)}
              </Typography>
              <Box
                sx={{
                  bgcolor: color,
                  backgroundImage: 'linear-gradient(180deg,#ffffff45,transparent)',
                  borderRadius: '10px 10px 0 0',
                  height: [76, 56, 42][row.rank - 1],
                  pt: 0.6,
                  fontWeight: 700,
                  fontSize: 24,
                  color: '#102847',
                }}
              >
                {row.rank}
              </Box>
            </Box>
          );
        })}
      </Stack>
    </Box>
  );
}

function Movement({ row }) {
  if (!row.rank) return '—';
  if (!row.previous_rank) return <Chip label="Mới" size="small" color="primary" variant="outlined" />;
  const up = row.delta > 0;
  const Icon = up ? ArrowUp : ArrowDown;
  return (
    <Tooltip title={'Kỳ trước xếp hạng ' + row.previous_rank}>
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="center"
        fontWeight={500}
        color={row.delta ? (up ? 'success.main' : 'error.main') : 'text.secondary'}
      >
        {row.delta ? (
          <>
            <Icon fontSize="small" titleAccess={up ? 'Tăng' : 'Giảm'} />
            {Math.abs(row.delta)}
          </>
        ) : (
          'Giữ hạng'
        )}
      </Stack>
    </Tooltip>
  );
}

function Rankings({ query }) {
  const { isAdmin } = useAuth();
  const profile = useOutletContext();
  const code = profile?.data?.data.account.user_code;
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [limit, setLimit] = useState(10);
  const [missing, setMissing] = useState(false);
  const { data, loading, error, reload } = useApi(() => apiGet('/leaderboard', isAdmin ? query : { preset: query.preset }), [], {
    intervalMs: 60000,
  });
  if (error) return <ErrorAlert message={error} onRetry={reload} />;
  if (loading || !data) return <LinearProgress />;
  const { members, previous } = data.data;
  if (!members.length) return <EmptyState title="Chưa có thành viên đang hoạt động" />;
  const mine = code && members.find(row => row.user_code === code);
  const ranked = members.filter((m) => m.rank);
  const rows = members.filter(
    (m) =>
      (!missing || m.missing) &&
      normalize(m.full_name + ' ' + m.user_code).includes(normalize(search.trim())),
  );
  const activePage = Math.min(page, Math.max(0, Math.ceil(rows.length / limit) - 1));
  return (
    <>
      {ranked.length ? (
        <Podium leaders={ranked.slice(0, 3)} range={data.data} />
      ) : (
        <Card>
          <EmptyState
            title="Chưa có phiên đủ Vào và Ra"
            description="Thành viên sẽ có hạng khi hoàn tất phiên đầu tiên trong khoảng đã chọn."
          />
        </Card>
      )}
      {mine && <Card variant="outlined" sx={{ p: 2, borderColor: 'primary.main' }}>
        <Stack direction="row" alignItems="center" justifyContent="space-around" gap={2} flexWrap="wrap">
          <Box textAlign="center"><Typography variant="body2" color="text.secondary">Hạng của bạn</Typography>
            <Typography variant="h6" color="primary">{mine.rank ? '#' + mine.rank + ' / ' + members.length : 'Chưa có hạng'}</Typography></Box>
          <Box textAlign="center"><Typography variant="body2" color="text.secondary">Giờ hợp lệ</Typography>
            <Typography variant="h6">{formatDuration(mine.seconds)}</Typography></Box>
          <Box textAlign="center"><Typography variant="body2" color="text.secondary">Biến động</Typography><Movement row={mine} /></Box>
        </Stack>
      </Card>}
      <Card>
        <Stack
          direction={{ xs: 'column', lg: 'row' }}
          alignItems={{ lg: 'center' }}
          spacing={1.5}
          sx={{ p: 2 }}
        >
          <Box flexGrow={1}>
            <Typography component="h2" variant="h6">
              {ranked.length}/{members.length} thành viên có hạng
            </Typography>
            <Typography variant="body2" color="text.secondary">
              So với {interval(previous)}
            </Typography>
          </Box>
          {isAdmin && <Chip
            label={'Thiếu lượt ra · ' + members.reduce((n, m) => n + m.missing, 0)}
            color={missing ? 'warning' : 'default'}
            variant={missing ? 'filled' : 'outlined'}
            aria-pressed={missing}
            sx={{ alignSelf: { xs: 'flex-start', lg: 'center' } }}
            onClick={() => {
              setMissing(!missing);
              setPage(0);
            }}
          />}
          <TextField
            size="small"
            placeholder="Tìm tên hoặc mã"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
            slotProps={{
              htmlInput: { 'aria-label': 'Tìm tên hoặc mã' },
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <Search />
                  </InputAdornment>
                ),
              },
            }}
          />
        </Stack>
        <TableContainer sx={{ position: 'relative' }}>
          <Table
            size="small"
            aria-label="Xếp hạng theo giờ hợp lệ"
            sx={(theme) => ({
              '& th': { whiteSpace: 'nowrap', bgcolor: 'action.hover' },
              '& td': { py: 1.2, whiteSpace: 'nowrap' },
              [theme.breakpoints.down('sm')]: {
                '& thead': {
                  display: 'block',
                  position: 'absolute',
                  width: 1,
                  height: 1,
                  overflow: 'hidden',
                  clipPath: 'inset(50%)',
                },
                '&, & tbody': { display: 'block' },
                '& tr': {
                  display: 'grid',
                  gridTemplateColumns: 'repeat(3,minmax(0,1fr))',
                  gap: 1,
                  px: 1.5,
                  py: 2,
                  borderTop: 1,
                  borderColor: 'divider',
                },
                '& td': {
                  display: 'block',
                  border: 0,
                  p: 0,
                  textAlign: 'left',
                  fontSize: 13,
                  whiteSpace: 'normal',
                },
                '& td:nth-of-type(1)': { display: 'none' },
                '& td:nth-of-type(2)': { gridColumn: '1 / 3', overflowWrap: 'anywhere' },
                '& td:last-of-type': {
                  gridRow: 1,
                  gridColumn: 3,
                  textAlign: 'center',
                  alignSelf: 'center',
                },
                '& td:nth-of-type(3)': { gridRow: 2, gridColumn: '1 / 3' },
                '& td:nth-of-type(4)': { gridRow: 2, gridColumn: 3 },
                '& td[data-label]::before': {
                  content: 'attr(data-label)',
                  display: 'block',
                  color: 'text.secondary',
                  fontWeight: 400,
                  fontSize: 12,
                },
              },
            })}
          >
            <TableHead>
              <TableRow>
                <TableCell align="center">Hạng</TableCell>
                <TableCell>Thành viên</TableCell>
                {['Giờ hợp lệ', 'Số ngày', 'TB/ngày', ...(isAdmin ? ['Thiếu ra', 'Hoàn thành'] : []), 'Thay đổi'].map((label) => (
                  <TableCell align={label === 'Thay đổi' ? 'center' : 'right'} key={label}>
                    {label}
                  </TableCell>
                ))}
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.slice(activePage * limit, (activePage + 1) * limit).map((m) => (
                <TableRow key={m.user_code} hover selected={m === mine}>
                  <TableCell align="center">
                    <strong>{m.rank ?? '—'}</strong>
                  </TableCell>
                  <TableCell>
                    <Stack direction="row" spacing={1.25} alignItems="center">
                      <Box component="strong" sx={{ display: { xs: 'inline', sm: 'none' } }}>
                        {m.rank ? '#' + m.rank : '—'}
                      </Box>
                      <MemberAvatar name={m.full_name} />
                      <Box>
                        {isAdmin ? <Link
                          component={RouterLink}
                          to={memberPath(m)}
                          fontWeight={500}
                          color="inherit"
                          underline="hover"
                        >
                          {m.full_name}
                        </Link> : <Typography fontWeight={500}>{m.full_name} {m === mine && <Chip label="Bạn" size="small" color="primary" />}</Typography>}
                        <Typography display="block" variant="caption" color="text.secondary">
                          {m.user_code}
                          {m.ongoing ? ' · Đang ở Lab' : ''}
                        </Typography>
                      </Box>
                    </Stack>
                  </TableCell>
                  <TableCell
                    data-label="Giờ hợp lệ"
                    align="right"
                    sx={{ fontWeight: 600, color: m.rank ? 'primary.main' : 'text.secondary' }}
                  >
                    {formatDuration(m.seconds)}
                  </TableCell>
                  <TableCell data-label="Số ngày" align="right">
                    {m.days}
                  </TableCell>
                  <TableCell data-label="TB/ngày" align="right">
                    {m.days ? formatDuration(m.average) : '—'}
                  </TableCell>
                  {isAdmin && <><TableCell
                    data-label="Thiếu ra"
                    align="right"
                    sx={{ color: m.missing ? 'warning.main' : 'text.secondary' }}
                  >
                    {m.missing}
                  </TableCell>
                  <TableCell data-label="Hoàn thành" align="right">
                    <Tooltip title={m.complete + ' lượt đủ · ' + m.missing + ' lượt thiếu ra'}>
                      <span>{m.completion === null ? '—' : m.completion + '%'}</span>
                    </Tooltip>
                  </TableCell></>}
                  <TableCell align="center">
                    <Movement row={m} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableContainer>
        {!rows.length && (
          <EmptyState
            title="Không có thành viên phù hợp"
            description="Thử đổi từ khóa hoặc bỏ lọc thiếu lượt ra."
          />
        )}
        {rows.length > 10 && (
          <TablePagination
            sx={{
              '& .MuiTablePagination-toolbar': { pl: { xs: 0.5, sm: 2 } },
              '& .MuiTablePagination-actions': { ml: { xs: 0, sm: 2 } },
            }}
            component="div"
            count={rows.length}
            page={activePage}
            rowsPerPage={limit}
            rowsPerPageOptions={[10, 25, 50]}
            labelRowsPerPage="Số dòng"
            onPageChange={(_, p) => setPage(p)}
            onRowsPerPageChange={(e) => {
              setLimit(Number(e.target.value));
              setPage(0);
            }}
          />
        )}
      </Card>
    </>
  );
}

export default function Leaderboard() {
  const [params, setParams] = useSearchParams();
  const [help, setHelp] = useState(false);
  // Re-evaluate quick ranges when an open dashboard crosses midnight.
  const [, setDay] = useState(() => dayjs().format('YYYY-MM-DD'));
  useEffect(() => {
    const timer = setInterval(() => setDay(dayjs().format('YYYY-MM-DD')), 60000);
    return () => clearInterval(timer);
  }, []);
  const { isAdmin } = useAuth();
  const preset = !isAdmin ? (params.get('preset') === 'month' ? 'month' : 'week') : params.get('preset') || 'week';
  const from = dayjs(params.get('from')),
    to = dayjs(params.get('to'));
  const range =
    preset === 'custom' && from.isValid() && to.isValid()
      ? { from, to, preset: null }
      : presetRange(presets.includes(preset) ? preset : 'week');
  const query = { ...toQuery(range), preset: range.preset };
  return (
    <Stack spacing={2}>
      <RangePicker
        value={range}
        presets={isAdmin ? presets : ['week', 'month']}
        allowCustom={isAdmin}
        onChange={(r) =>
          setParams(r.preset ? { preset: r.preset } : { preset: 'custom', ...toQuery(r) }, { replace: true })
        }
      />
      <Box>
        <Stack direction="row" alignItems="center" justifyContent="space-between" spacing={1}>
          <Typography variant="body2" color="text.secondary">
            Chỉ tính giờ của các phiên đã đủ Vào và Ra.
          </Typography>
          <Button size="small" sx={{ flexShrink: 0 }} aria-expanded={help} onClick={() => setHelp(!help)}>
            Cách tính hạng
          </Button>
        </Stack>
        <Collapse in={help}>
          <Typography variant="body2" sx={{ pt: 1, maxWidth: 850 }}>
            Xếp theo tổng thời gian hợp lệ đến từng giây. Bằng giờ thì đồng hạng. Số ngày và trung bình chỉ
            tính ngày có phiên hợp lệ. Tuần và tháng so với cùng giai đoạn kỳ trước.
            {isAdmin && ' Tỷ lệ hoàn thành tính trên phiên đủ và thiếu Ra, bỏ qua phiên đang mở. Khoảng tự chọn so với số ngày tương đương liền trước.'}
          </Typography>
        </Collapse>
      </Box>
      <Rankings key={JSON.stringify(query)} query={query} />
    </Stack>
  );
}
