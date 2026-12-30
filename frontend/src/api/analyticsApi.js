import { apiClient } from './client';

export async function getOverviewAnalytics() {
  const res = await apiClient.get('/analytics/overview');
  return res.data.data;
}

export async function getLeadsAnalytics() {
  const res = await apiClient.get('/analytics/leads');
  return res.data.data;
}

export async function getWebsitesAnalytics() {
  const res = await apiClient.get('/analytics/websites');
  return res.data.data;
}
