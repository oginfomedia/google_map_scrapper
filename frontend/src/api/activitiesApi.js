import { apiClient } from './client';

export async function getActivities(params = {}) {
  const { data } = await apiClient.get('/activities', { params });
  return data.data;
}

export async function markActivityAsRead(id) {
  const { data } = await apiClient.patch(`/activities/${id}/read`);
  return data.data.notification;
}

export async function markAllActivitiesAsRead(category = '') {
  const { data } = await apiClient.patch('/activities/read-all', {}, {
    params: category ? { category } : undefined,
  });
  return data.data;
}
