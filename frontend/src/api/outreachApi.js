import { apiClient } from './client';

export async function generateOutreachDraft(payload) {
  const { data } = await apiClient.post('/outreach/generate', payload);
  return data.data;
}

export async function listEmailDrafts(params = {}) {
  const { data } = await apiClient.get('/outreach/drafts', { params });
  return data.data;
}

export async function getEmailDraft(id) {
  const { data } = await apiClient.get(`/outreach/drafts/${id}`);
  return data.data.draft;
}

export async function updateEmailDraft(id, payload) {
  const { data } = await apiClient.patch(`/outreach/drafts/${id}`, payload);
  return data.data.draft;
}

export async function validateRecipientEmail(id, payload) {
  const { data } = await apiClient.post(`/outreach/drafts/${id}/recipient`, payload);
  return data.data.recipientInfo;
}

export async function sendEmailDraft(id, payload) {
  const { data } = await apiClient.post(`/outreach/drafts/${id}/send`, payload);
  return data.data;
}

export async function getGmailStatus() {
  const { data } = await apiClient.get('/outreach/gmail/status');
  return data.data;
}

export async function getGmailAuthUrl() {
  const { data } = await apiClient.get('/outreach/gmail/auth-url');
  return data.data;
}

export async function disconnectGmail() {
  const { data } = await apiClient.post('/outreach/gmail/disconnect');
  return data.data;
}
