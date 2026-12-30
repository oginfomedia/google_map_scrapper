const axios = require('axios');
const { env } = require('../config/env');
const AppError = require('../utils/AppError');

async function requestWithLocalhostFallback(requestFn, path) {
  const primaryUrl = `${env.AI_SERVICE_URL}${path}`;
  try {
    return await requestFn(primaryUrl);
  } catch (error) {
    // On Windows/Node 24, localhost may resolve to ::1 while uvicorn binds 127.0.0.1
    const isConnRefused =
      !error.response &&
      (error.code === 'ECONNREFUSED' || String(error.message).includes('ECONNREFUSED'));
    if (isConnRefused && env.AI_SERVICE_URL.includes('://localhost')) {
      const ipv4Url = `${env.AI_SERVICE_URL.replace('://localhost', '://127.0.0.1')}${path}`;
      return requestFn(ipv4Url);
    }
    throw error;
  }
}

async function checkAiEngineHealth(options = {}) {
  const httpClient = options.httpClient || axios;
  const timeout = options.timeout || 2000;
  try {
    const response = await requestWithLocalhostFallback(
      (url) => httpClient.get(url, { timeout }),
      '/health'
    );
    return {
      status: response.data?.status === 'ok' ? 'connected' : 'degraded',
      modelConfigured: Boolean(response.data?.geminiConfigured),
    };
  } catch (error) {
    return {
      status: 'disconnected',
      error: error.message,
    };
  }
}

async function callAiEngine(path, payload, options = {}) {
  const httpClient = options.httpClient || axios;
  const timeout = options.timeout || 25000;

  try {
    const response = await requestWithLocalhostFallback(
      (url) =>
        httpClient.post(url, payload, {
          timeout,
          headers: { 'Content-Type': 'application/json' },
        }),
      path
    );
    return response.data;
  } catch (error) {
    if (error.response) {
      const httpStatus = error.response.status;
      const detail =
        error.response.data?.detail ||
        error.response.data?.error?.message ||
        error.message;

      if (httpStatus === 429) {
        throw new AppError(`AI Engine rate/quota limit: ${detail}`, 429, 'AI_ENGINE_RATE_LIMIT');
      }
      if (httpStatus === 503) {
        throw new AppError(`AI Engine not configured: ${detail}`, 503, 'AI_ENGINE_NOT_CONFIGURED');
      }

      const mappedStatus = httpStatus >= 500 ? 502 : httpStatus;
      throw new AppError(`AI Engine error: ${detail}`, mappedStatus, 'AI_ENGINE_ERROR');
    }
    throw new AppError(
      `AI Engine service is unreachable at ${env.AI_SERVICE_URL} (ensure FastAPI is running on port 8000): ${error.message}`,
      503,
      'AI_ENGINE_UNAVAILABLE'
    );
  }
}

function analyzeWebsite(payload, options = {}) {
  return callAiEngine('/api/v1/analyze-website', payload, options);
}

function qualifyLead(payload, options = {}) {
  return callAiEngine('/api/v1/qualify-lead', payload, options);
}

function generateOutreach(payload, options = {}) {
  return callAiEngine('/api/v1/generate-outreach', payload, options);
}

module.exports = {
  checkAiEngineHealth,
  callAiEngine,
  analyzeWebsite,
  qualifyLead,
  generateOutreach,
};
