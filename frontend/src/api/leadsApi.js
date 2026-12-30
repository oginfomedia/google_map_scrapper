import { apiClient } from './client';

export async function listLeads(params = {}) {
  const res = await apiClient.get('/leads', { params });
  return res.data.data;
}

export async function getLead(id) {
  const res = await apiClient.get(`/leads/${id}`);
  return res.data.data.lead;
}

export async function updateLead(id, payload) {
  const res = await apiClient.patch(`/leads/${id}`, payload);
  return res.data.data.lead;
}

export async function deleteLead(id) {
  const res = await apiClient.delete(`/leads/${id}`);
  return res.data.data;
}

export async function exportLeadsCsv(params = {}) {
  const res = await apiClient.get('/leads/export', {
    params,
    responseType: 'blob',
  });
  const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8;' });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', `maplead-leads-${new Date().toISOString().slice(0, 10)}.csv`);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}
