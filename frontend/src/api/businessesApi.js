import { apiClient } from './client';

export async function listBusinesses(params = {}) {
  const res = await apiClient.get('/businesses', { params });
  return res.data.data;
}

export async function getBusiness(id) {
  const res = await apiClient.get(`/businesses/${id}`);
  return res.data.data.business;
}
