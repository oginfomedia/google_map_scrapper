import { apiClient } from './client';

export async function listFollowUps(params = {}) {
  const { data } = await apiClient.get('/follow-ups', { params });
  return data.data;
}

export async function createFollowUp(payload) {
  const { data } = await apiClient.post('/follow-ups', payload);
  return data.data.followUp;
}

export async function updateFollowUp(id, payload) {
  const { data } = await apiClient.patch(`/follow-ups/${id}`, payload);
  return data.data.followUp;
}

export async function deleteFollowUp(id) {
  const { data } = await apiClient.delete(`/follow-ups/${id}`);
  return data.data;
}
