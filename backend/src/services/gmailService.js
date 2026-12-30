const jwt = require('jsonwebtoken');
const { env } = require('../config/env');

function getGmailModule() {
  return require('googleapis/build/src/apis/gmail');
}

function getOAuth2Module() {
  return require('googleapis/build/src/apis/oauth2');
}
const { prisma: defaultPrisma } = require('../config/prisma');
const { encryptText, decryptText } = require('../utils/encryption');
const logger = require('../config/logger');
const AppError = require('../utils/AppError');

const GMAIL_SCOPES = [
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/userinfo.email',
];

function getRedirectUri() {
  return env.GOOGLE_OAUTH_REDIRECT_URI && env.GOOGLE_OAUTH_REDIRECT_URI.trim()
    ? env.GOOGLE_OAUTH_REDIRECT_URI.trim()
    : `http://localhost:${env.PORT}/api/v1/outreach/gmail/callback`;
}

function isGmailOAuthConfigured() {
  return Boolean(
    env.GOOGLE_OAUTH_CLIENT_ID &&
      env.GOOGLE_OAUTH_CLIENT_ID.trim() &&
      env.GOOGLE_OAUTH_CLIENT_SECRET &&
      env.GOOGLE_OAUTH_CLIENT_SECRET.trim()
  );
}

function createOAuth2Client(oauth2Factory) {
  if (!isGmailOAuthConfigured()) {
    throw new AppError(
      'Gmail OAuth 2.0 is not configured. Add GOOGLE_OAUTH_CLIENT_ID and GOOGLE_OAUTH_CLIENT_SECRET in backend/.env.',
      503,
      'GMAIL_OAUTH_NOT_CONFIGURED'
    );
  }
  if (typeof oauth2Factory === 'function') {
    return oauth2Factory();
  }
  const { auth } = getGmailModule();
  return new auth.OAuth2(
    env.GOOGLE_OAUTH_CLIENT_ID.trim(),
    env.GOOGLE_OAUTH_CLIENT_SECRET.trim(),
    getRedirectUri()
  );
}

function createOAuthStateToken(userId) {
  return jwt.sign({ sub: userId, purpose: 'gmail_oauth' }, env.JWT_SECRET, {
    expiresIn: '15m',
  });
}

function verifyOAuthStateToken(state) {
  try {
    const decoded = jwt.verify(state, env.JWT_SECRET);
    if (!decoded || decoded.purpose !== 'gmail_oauth' || !decoded.sub) {
      throw new AppError('Invalid Gmail OAuth state token', 400, 'INVALID_OAUTH_STATE');
    }
    return decoded.sub;
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError('Expired or invalid Gmail OAuth state parameter', 400, 'INVALID_OAUTH_STATE');
  }
}

function getGmailAuthUrl(userId, deps = {}) {
  const oauth2Client = createOAuth2Client(deps.oauth2Factory);
  const state = createOAuthStateToken(userId);
  const authUrl = oauth2Client.generateAuthUrl({
    access_type: 'offline',
    prompt: 'consent',
    scope: GMAIL_SCOPES,
    state,
  });

  return {
    authUrl,
    redirectUri: getRedirectUri(),
  };
}

async function resolveConnectedEmail(oauth2Client, deps = {}) {
  if (deps.googleClient) {
    if (typeof deps.googleClient.getEmail === 'function') {
      return deps.googleClient.getEmail(oauth2Client);
    }
  }
  const { oauth2: buildOAuth2 } = getOAuth2Module();
  const oauth2 = buildOAuth2({ version: 'v2', auth: oauth2Client });
  try {
    const profileRes = await oauth2.userinfo.get();
    if (profileRes?.data?.email) {
      return profileRes.data.email;
    }
  } catch {
    // Fallback to Gmail users.getProfile if userinfo fails
  }
  const { gmail: buildGmail } = getGmailModule();
  const gmail = buildGmail({ version: 'v1', auth: oauth2Client });
  const gmailProfile = await gmail.users.getProfile({ userId: 'me' });
  return gmailProfile?.data?.emailAddress || null;
}

async function handleGmailOAuthCallback({ code, state, error }, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;

  if (error) {
    if (error === 'access_denied') {
      throw new AppError(
        'Google OAuth Error 403 (access_denied): This app is currently in Google OAuth Testing mode. Add your Gmail address under Google Cloud Console -> Google Auth Platform -> Audience -> Test users, then retry connecting Gmail.',
        400,
        'GMAIL_OAUTH_DENIED'
      );
    }
    throw new AppError(`Gmail authorization was denied: ${error}`, 400, 'GMAIL_OAUTH_DENIED');
  }

  if (!code || !state) {
    throw new AppError('Missing OAuth authorization code or state parameter', 400, 'INVALID_OAUTH_CALLBACK');
  }

  const userId = verifyOAuthStateToken(state);
  const oauth2Client = createOAuth2Client(deps.oauth2Factory);

  let tokens;
  try {
    const tokenResponse = await oauth2Client.getToken(code);
    tokens = tokenResponse.tokens;
  } catch (err) {
    logger.error('Gmail OAuth token exchange failed', { userId, error: err.message });
    throw new AppError(
      `Failed to exchange Gmail authorization code: ${err.message}`,
      401,
      'GMAIL_AUTH_FAILED'
    );
  }

  if (!tokens || !tokens.access_token) {
    throw new AppError('Gmail OAuth did not return a valid access token', 401, 'GMAIL_AUTH_FAILED');
  }

  oauth2Client.setCredentials(tokens);

  const existingUser = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, gmailTokensEncrypted: true },
  });
  if (!existingUser) {
    throw new AppError('User not found for Gmail connection', 404, 'USER_NOT_FOUND');
  }

  let mergedTokens = { ...tokens };
  if (!mergedTokens.refresh_token && existingUser.gmailTokensEncrypted) {
    try {
      const previous = JSON.parse(decryptText(existingUser.gmailTokensEncrypted));
      if (previous?.refresh_token) {
        mergedTokens.refresh_token = previous.refresh_token;
      }
    } catch {
      // Ignore unreadable old tokens
    }
  }

  let gmailEmail = null;
  try {
    gmailEmail = await resolveConnectedEmail(oauth2Client, deps);
  } catch (err) {
    logger.warn('Could not read Gmail profile email after OAuth', { userId, error: err.message });
  }

  const encryptedTokens = encryptText(JSON.stringify(mergedTokens));
  const connectedAt = new Date();

  await prisma.user.update({
    where: { id: userId },
    data: {
      gmailEmail,
      gmailTokensEncrypted: encryptedTokens,
      gmailConnectedAt: connectedAt,
    },
  });

  return {
    connected: true,
    gmailEmail,
    connectedAt,
  };
}

async function disconnectGmail(userId, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;
  await prisma.user.update({
    where: { id: userId },
    data: {
      gmailEmail: null,
      gmailTokensEncrypted: null,
      gmailConnectedAt: null,
    },
  });
  return { connected: false, gmailEmail: null };
}

async function getAuthorizedGmailContext(userId, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      gmailEmail: true,
      gmailTokensEncrypted: true,
      gmailConnectedAt: true,
    },
  });

  if (!user || !user.gmailTokensEncrypted) {
    throw new AppError(
      'Gmail account is not connected. Connect your Gmail account in Email Drafts or Settings before sending.',
      400,
      'GMAIL_NOT_CONNECTED'
    );
  }

  let storedTokens;
  try {
    storedTokens = JSON.parse(decryptText(user.gmailTokensEncrypted));
  } catch {
    throw new AppError(
      'Stored Gmail credentials could not be decrypted. Please reconnect Gmail.',
      401,
      'GMAIL_AUTH_FAILED'
    );
  }

  const oauth2Client = createOAuth2Client(deps.oauth2Factory);
  oauth2Client.setCredentials(storedTokens);

  const needsRefresh =
    Boolean(storedTokens.expiry_date) && Number(storedTokens.expiry_date) <= Date.now() + 60 * 1000;

  if (needsRefresh && storedTokens.refresh_token) {
    try {
      const refreshed = await oauth2Client.refreshAccessToken();
      const updatedTokens = {
        ...storedTokens,
        ...(refreshed.credentials || {}),
        refresh_token: refreshed.credentials?.refresh_token || storedTokens.refresh_token,
      };
      oauth2Client.setCredentials(updatedTokens);
      await prisma.user.update({
        where: { id: userId },
        data: {
          gmailTokensEncrypted: encryptText(JSON.stringify(updatedTokens)),
        },
      });
    } catch (err) {
      logger.error('Failed to refresh Gmail OAuth token', { userId, error: err.message });
      throw new AppError(
        'Gmail OAuth token expired and refresh failed. Please reconnect your Gmail account.',
        401,
        'GMAIL_AUTH_FAILED'
      );
    }
  }

  const gmailApi = deps.gmailApi || getGmailModule().gmail({ version: 'v1', auth: oauth2Client });
  return { oauth2Client, gmailApi, gmailEmail: user.gmailEmail };
}

function sanitizeHeaderValue(value) {
  return String(value || '').replace(/[\r\n]+/g, ' ').trim();
}

function buildRawMimeMessage({ to, from, subject, body }) {
  const safeSubject = sanitizeHeaderValue(subject);
  const encodedSubject = `=?UTF-8?B?${Buffer.from(safeSubject, 'utf8').toString('base64')}?=`;
  const lines = [
    ...(from ? [`From: ${sanitizeHeaderValue(from)}`] : []),
    `To: ${sanitizeHeaderValue(to)}`,
    `Subject: ${encodedSubject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    String(body || ''),
  ];

  return Buffer.from(lines.join('\r\n'), 'utf8').toString('base64url');
}

async function createGmailDraft(userId, { to, subject, body }, deps = {}) {
  const { gmailApi, gmailEmail } = await getAuthorizedGmailContext(userId, deps);
  const raw = buildRawMimeMessage({ to, from: gmailEmail, subject, body });

  try {
    const response = await gmailApi.users.drafts.create({
      userId: 'me',
      requestBody: {
        message: { raw },
      },
    });
    if (!response?.data?.id) {
      throw new Error('Gmail API returned empty draft ID');
    }
    return { gmailDraftId: response.data.id };
  } catch (err) {
    const status = err?.code === 401 || err?.response?.status === 401 ? 401 : 502;
    throw new AppError(
      `Failed to create Gmail draft: ${err.message}`,
      status,
      status === 401 ? 'GMAIL_AUTH_FAILED' : 'GMAIL_API_ERROR'
    );
  }
}

async function sendGmailMessage(userId, { to, subject, body }, deps = {}) {
  const { gmailApi, gmailEmail } = await getAuthorizedGmailContext(userId, deps);
  const raw = buildRawMimeMessage({ to, from: gmailEmail, subject, body });

  try {
    const response = await gmailApi.users.messages.send({
      userId: 'me',
      requestBody: { raw },
    });

    if (!response?.data?.id) {
      throw new AppError(
        'Gmail API did not return a confirmed message ID.',
        502,
        'GMAIL_SEND_UNCONFIRMED'
      );
    }

    return {
      gmailMessageId: response.data.id,
      threadId: response.data.threadId || null,
      senderEmail: gmailEmail,
    };
  } catch (err) {
    if (err instanceof AppError) throw err;
    const status = err?.code === 401 || err?.response?.status === 401 ? 401 : 502;
    throw new AppError(
      `Failed to send email via Gmail API: ${err.message}`,
      status,
      status === 401 ? 'GMAIL_AUTH_FAILED' : 'GMAIL_SEND_FAILED'
    );
  }
}

async function getGmailConnectionStatus(userId, deps = {}) {
  const prisma = deps.prisma || defaultPrisma;
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      gmailEmail: true,
      gmailTokensEncrypted: true,
      gmailConnectedAt: true,
    },
  });

  const appConfigured = isGmailOAuthConfigured();
  if (!user?.gmailTokensEncrypted || !user?.gmailConnectedAt) {
    return {
      appConfigured,
      connected: false,
      gmailEmail: user?.gmailEmail || null,
      connectedAt: user?.gmailConnectedAt || null,
      hasAccessToken: false,
      hasRefreshToken: false,
      tokenExpired: false,
      needsReconnect: false,
    };
  }

  let hasAccessToken = false;
  let hasRefreshToken = false;
  let tokenExpired = false;
  let decryptOk = false;

  try {
    const stored = JSON.parse(decryptText(user.gmailTokensEncrypted));
    decryptOk = true;
    hasAccessToken = Boolean(stored?.access_token);
    hasRefreshToken = Boolean(stored?.refresh_token);
    tokenExpired = Boolean(stored?.expiry_date) && Number(stored.expiry_date) <= Date.now() + 60 * 1000;
  } catch {
    decryptOk = false;
  }

  const usable = Boolean(decryptOk && hasAccessToken && (!tokenExpired || hasRefreshToken));

  return {
    appConfigured,
    connected: usable,
    gmailEmail: user.gmailEmail || null,
    connectedAt: user.gmailConnectedAt || null,
    hasAccessToken,
    hasRefreshToken,
    tokenExpired,
    needsReconnect: !usable,
  };
}

module.exports = {
  GMAIL_SCOPES,
  isGmailOAuthConfigured,
  getRedirectUri,
  getGmailAuthUrl,
  handleGmailOAuthCallback,
  disconnectGmail,
  getAuthorizedGmailContext,
  buildRawMimeMessage,
  createGmailDraft,
  sendGmailMessage,
  getGmailConnectionStatus,
};
