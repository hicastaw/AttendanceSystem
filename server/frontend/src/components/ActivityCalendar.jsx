import { useEffect, useRef, useState } from 'react';
import { Box, Card, Chip, LinearProgress, Stack, Tooltip, Typography } from '@mui/material';
import dayjs from 'dayjs';
import { apiGet } from '../api/client.js';
import useApi from '../hooks/useApi.js';
import { formatDate, formatDuration } from '../utils/format.js';
import { ErrorAlert } from './common.jsx';

const shades = ['action.hover', '#b8e2dc', '#69c7b7', '#20988b', '#09645f'];
const ranges = ['Chưa có giờ hợp lệ', 'Dưới 2 giờ', 'Từ 2 đến dưới 4 giờ', 'Từ 4 đến dưới 6 giờ', 'Từ 6 giờ'];
const level = (s) => (s === 0 ? 0 : Math.min(4, 1 + Math.floor(s / 7200)));
const describe = (d) =>
  [
    formatDate(d.day),
    formatDuration(d.seconds),
    d.complete + ' lượt đủ',
    d.missing && d.missing + ' lượt thiếu Ra',
    d.ongoing && 'Đang ở Lab',
  ]
    .filter(Boolean)
    .join(' · ');

export default function ActivityCalendar({ code }) {
  const { data, loading, error, reload } = useApi(() => apiGet(code ? '/activity/' + encodeURIComponent(code) : '/me/activity'), [], {
    intervalMs: 60000,
  });
  const [selected, setSelected] = useState('');
  const scroll = useRef(null);
  const loaded = Boolean(data);
  useEffect(() => {
    if (scroll.current) scroll.current.scrollLeft = scroll.current.scrollWidth;
  }, [loaded]);
  if (error) return <ErrorAlert message={error} onRetry={reload} />;
  if (loading || !data) return <LinearProgress />;
  const { days, current, longest } = data.data;
  const first = (dayjs(days[0].day).day() + 6) % 7;
  const weeks = Math.ceil((first + days.length) / 7);
  const day = days.find((d) => d.day === selected) || days.at(-1);
  function move(e, index) {
    const offset = { ArrowUp: -1, ArrowDown: 1, ArrowLeft: -7, ArrowRight: 7 }[e.key];
    if (!offset) return;
    e.preventDefault();
    const next = days[index + offset];
    if (!next) return;
    setSelected(next.day);
    scroll.current.querySelector('[data-day="' + next.day + '"]').focus();
  }
  return (
    <Card sx={{ p: 2 }}>
      <Stack direction="row" gap={1} flexWrap="wrap" alignItems="center">
        <Typography component="h3" variant="subtitle1" fontWeight={500} flexGrow={1}>
          Hoạt động trong 365 ngày qua
        </Typography>
        <Chip color="primary" variant="outlined" label={'Chuỗi hiện tại · ' + current + ' ngày'} />
        <Chip label={'Dài nhất · ' + longest + ' ngày'} />
      </Stack>
      <Box sx={{ overflowX: 'auto', mt: 2, pb: 1 }} ref={scroll}>
        <Box
          sx={{
            display: 'grid',
            minWidth: 860,
            gap: '3px',
            gridTemplateColumns: '25px repeat(' + weeks + ', minmax(0,1fr))',
            gridTemplateRows: '22px repeat(7,auto)',
            fontSize: 12,
            color: 'text.secondary',
            alignItems: 'center',
          }}
        >
          {['T2', 'T4', 'T6', 'CN'].map((label, i) => (
            <Box key={label} sx={{ gridColumn: 1, gridRow: 2 + i * 2 }}>
              {label}
            </Box>
          ))}
          {days.map((d, i) => {
            const col = 2 + Math.floor((first + i) / 7);
            const row = 2 + ((first + i) % 7);
            return d.day.endsWith('-01') && col <= weeks ? (
              <Box key={d.day} sx={{ gridRow: 1, gridColumn: col, whiteSpace: 'nowrap' }}>
                Th {Number(d.day.slice(5, 7))}
              </Box>
            ) : null;
          })}
          {days.map((d, i) => (
            <Tooltip key={d.day} title={describe(d)} arrow>
              <Box
                component="button"
                type="button"
                aria-label={describe(d)}
                aria-pressed={day === d}
                tabIndex={day === d ? 0 : -1}
                data-day={d.day}
                onKeyDown={(e) => move(e, i)}
                onClick={() => setSelected(d.day)}
                sx={{
                  gridColumn: 2 + Math.floor((first + i) / 7),
                  gridRow: 2 + ((first + i) % 7),
                  aspectRatio: '1',
                  width: '100%',
                  borderRadius: '3px',
                  border: 0,
                  p: 0,
                  cursor: 'pointer',
                  bgcolor: shades[level(d.seconds)],
                  boxShadow: d.missing ? 'inset 0 -3px #ed8500' : 'none',
                  '&:hover,&:focus-visible,&[aria-pressed=true]': {
                    outline: '2px solid',
                    outlineColor: 'primary.main',
                  },
                }}
              />
            </Tooltip>
          ))}
        </Box>
      </Box>
      <Stack
        direction="row"
        alignItems="center"
        justifyContent="space-between"
        gap={1}
        flexWrap="wrap"
        mt={1}
      >
        <Typography variant="body2" aria-live="polite">
          {describe(day)}
        </Typography>
        <Stack direction="row" gap={0.6} alignItems="center" color="text.secondary" fontSize={12}>
          0 giờ
          {shades.map((color, i) => (
            <Tooltip key={color} title={ranges[i]}>
              <Box sx={{ bgcolor: color, width: 14, height: 14, borderRadius: '3px' }} />
            </Tooltip>
          ))}
          6+ giờ
        </Stack>
      </Stack>
      <Typography display="block" variant="caption" color="text.secondary" mt={1}>
        Chọn một ô để xem ngày. Vạch cam đánh dấu thiếu lượt ra. Chuỗi tính theo các ngày liên tiếp có phiên
        hoàn tất, đến hôm nay hoặc hôm qua.
      </Typography>
    </Card>
  );
}
