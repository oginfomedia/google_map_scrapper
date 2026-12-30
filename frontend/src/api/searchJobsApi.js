import { apiClient } from './client';

export async function getSearchOptions() {
  const res = await apiClient.get('/search-jobs/options');
  return res.data.data;
}

export async function createSearchJob(payload) {
  const res = await apiClient.post('/search-jobs', payload);
  return res.data.data.searchJob;
}

export async function listSearchJobs(params = {}) {
  const res = await apiClient.get('/search-jobs', { params });
  return res.data.data;
}

export async function getSearchJob(id) {
  const res = await apiClient.get(`/search-jobs/${id}`);
  return res.data.data.searchJob;
}

export async function retrySearchJob(id) {
  const res = await apiClient.post(`/search-jobs/${id}/retry`);
  return res.data.data;
}

export async function cancelSearchJob(id) {
  const res = await apiClient.post(`/search-jobs/${id}/cancel`);
  return res.data.data;
}
