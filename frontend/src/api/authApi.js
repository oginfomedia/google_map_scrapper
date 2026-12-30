import { apiClient } from './client';

export async function registerUser(payload) {
  const res = await apiClient.post('/auth/register', payload);
  return res.data.data;
}

export async function loginUser(payload) {
  const res = await apiClient.post('/auth/login', payload);
  return res.data.data;
}

export async function fetchProfile() {
  const res = await apiClient.get('/auth/profile');
  return res.data.data.user;
}

export async function updateProfile(payload) {
  const res = await apiClient.patch('/auth/profile', payload);
  return res.data.data.user;
}
