import { useState } from 'react';
import { Box, Button, ToggleButton, ToggleButtonGroup, Stack, TextField } from '@mui/material';
import dayjs from 'dayjs';
import { PRESETS, presetRange, toQuery } from './RangePicker.jsx';

export default function MemberRange({ value, onChange, personal = false }) {
  const presets = personal ? ['week', 'month', 'last30'] : ['today', 'last7', 'last30'];
  const [custom, setCustom] = useState(!value.preset);
  const [dates, setDates] = useState(toQuery(value));
  const today = dayjs().format('YYYY-MM-DD');
  const span = dayjs(dates.to).diff(dayjs(dates.from), 'day');
  const valid = dates.from >= '1900-01-01' && dates.to <= today && span >= 0 && span < 366;
  return <Stack spacing={1.5}>
    <ToggleButtonGroup size="small" exclusive aria-label="Khoảng thời gian" value={custom ? 'custom' : value.preset}
      sx={{ alignSelf: 'start', maxWidth: '100%', '& button': { px: { xs: 0.9, sm: 2 }, textTransform: 'none' } }}
      onChange={(_, key) => {
        if (!key) return;
        setCustom(key === 'custom');
        if (key === 'custom') setDates(toQuery(value));
        else onChange(presetRange(key));
      }}>
      {presets.map(key => <ToggleButton key={key} value={key}>{PRESETS[key].label}</ToggleButton>)}
      <ToggleButton value="custom">Tùy chọn</ToggleButton>
    </ToggleButtonGroup>
    {custom && <Box component="form" sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}
      onSubmit={e => { e.preventDefault(); if (valid) onChange({ preset: null, from: dayjs(dates.from), to: dayjs(dates.to) }); }}>
      {['from', 'to'].map(key => <TextField key={key} required size="small" type="date"
        label={key === 'from' ? 'Từ ngày' : 'Đến ngày'} value={dates[key]}
        slotProps={{ inputLabel: { shrink: true }, htmlInput: { min: '1900-01-01', max: today } }}
        onChange={e => setDates({ ...dates, [key]: e.target.value })} />)}
      <Button type="submit" disabled={!valid} variant="outlined">{valid ? 'Áp dụng' : 'Chọn từ 1 đến 366 ngày'}</Button>
    </Box>}
  </Stack>;
}
