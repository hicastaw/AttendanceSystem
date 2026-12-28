import { useState } from 'react';
import { Paper, Stack, TextField, LinearProgress } from '@mui/material';
import { DataGrid } from '@mui/x-data-grid';
import { apiGet } from '../api/client.js';
import useApi from '../hooks/useApi.js';
import { ErrorAlert } from '../components/common.jsx';

const columns = [
  { field: 'user_code', headerName: 'Mã', minWidth: 100, flex: 1 },
  { field: 'full_name', headerName: 'Họ và tên', minWidth: 160, flex: 3 },
];

export default function Directory() {
  const [search, setSearch] = useState('');
  const { data, loading, error, reload } = useApi(() => apiGet('/users'));
  const rows = (data?.data || []).filter(row =>
    (row.full_name + ' ' + row.user_code).toLowerCase().includes(search.trim().toLowerCase()));
  return <Stack spacing={2}>
    <TextField size="small" label="Tìm tên hoặc mã" value={search} onChange={e => setSearch(e.target.value)} />
    <ErrorAlert message={error} onRetry={reload} />
    {loading ? <LinearProgress /> : <Paper variant="outlined">
      <DataGrid autoHeight columns={columns} rows={rows} getRowId={row => row.user_code}
        disableRowSelectionOnClick initialState={{ pagination: { paginationModel: { pageSize: 25 } } }} />
    </Paper>}
  </Stack>;
}
