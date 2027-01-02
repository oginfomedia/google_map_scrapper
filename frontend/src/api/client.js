import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api/v1';

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: 15000,
  headers: {
    'Content-Type': 'application/json',
  },
});

export const AUTH_UNAUTHORIZED_EVENT = 'maplead:unauthorized';

apiClient.interceptors.request.use((config) => {
  const token = localStorage.getItem('maplead_token');
  if (token && token.trim()) {
    config.headers.Authorization = `Bearer ${token.trim()}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    const requestUrl = error.config?.url || '';
    const isAuthCredentialEndpoint =
      requestUrl.includes('/auth/login') ||
      requestUrl.includes('/auth/register') ||
      requestUrl.includes('/auth/forgot-password') ||
      requestUrl.includes('/auth/reset-password');

    if (error.response?.status === 401 && !isAuthCredentialEndpoint) {
      const hadToken = Boolean(localStorage.getItem('maplead_token'));
      localStorage.removeItem('maplead_token');

      if (typeof window !== 'undefined') {
        const apiErr = error.response?.data?.error;
        window.dispatchEvent(
          new CustomEvent(AUTH_UNAUTHORIZED_EVENT, {
            detail: {
              url: requestUrl,
              hadToken,
              code: apiErr?.code || 'UNAUTHORIZED',
              message:
                apiErr?.message ||
                (hadToken ? 'Your session has expired. Please sign in again.' : 'Authentication required.'),
            },
          })
        );
      }
    }
    return Promise.reject(error);
  }
);

export function extractApiError(error, fallback = 'Something went wrong') {
  const apiErr = error?.response?.data?.error;
  if (apiErr?.details?.length) {
    return apiErr.details.map((d) => `${d.field}: ${d.message}`).join(' • ');
  }
  return apiErr?.message || error?.message || fallback;
}

export async function fetchHealth() {
  const response = await apiClient.get('/health');
  return response.data;
}
