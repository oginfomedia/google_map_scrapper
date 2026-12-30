import { apiClient } from './client';

export async function getIntegrationsStatus() {
  const res = await apiClient.get('/settings/integrations');
  return res.data.data;
}
