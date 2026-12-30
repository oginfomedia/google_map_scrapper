const { env } = require('../config/env');
const outreachService = require('../services/outreachService');
const gmailService = require('../services/gmailService');

async function generateDraft(req, res, next) {
  try {
    if (req.body.async) {
      const queued = await outreachService.enqueueOutreachGeneration(req.user.id, req.body);
      return res.status(202).json({ success: true, data: queued });
    }
    const result = await outreachService.generateOutreachDraft(req.user.id, req.body);
    return res.status(201).json({ success: true, data: result });
  } catch (error) {
    return next(error);
  }
}

async function listDrafts(req, res, next) {
  try {
    const data = await outreachService.listEmailDrafts(req.user.id, req.query);
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return next(error);
  }
}

async function getDraft(req, res, next) {
  try {
    const draft = await outreachService.getEmailDraftById(req.user.id, req.params.id);
    return res.status(200).json({ success: true, data: { draft } });
  } catch (error) {
    return next(error);
  }
}

async function updateDraft(req, res, next) {
  try {
    const draft = await outreachService.updateEmailDraft(req.user.id, req.params.id, req.body);
    return res.status(200).json({ success: true, data: { draft } });
  } catch (error) {
    return next(error);
  }
}

async function validateRecipient(req, res, next) {
  try {
    const recipientInfo = await outreachService.saveAndValidateRecipientEmail(
      req.user.id,
      req.params.id,
      req.body
    );
    return res.status(200).json({ success: true, data: { recipientInfo } });
  } catch (error) {
    return next(error);
  }
}

async function sendDraft(req, res, next) {
  try {
    const result = await outreachService.sendEmailDraft(req.user.id, req.params.id, req.body);
    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    return next(error);
  }
}

async function getGmailStatus(req, res, next) {
  try {
    const status = await gmailService.getGmailConnectionStatus(req.user.id);
    return res.status(200).json({ success: true, data: status });
  } catch (error) {
    return next(error);
  }
}

async function getGmailAuthUrl(req, res, next) {
  try {
    const data = gmailService.getGmailAuthUrl(req.user.id);
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return next(error);
  }
}

async function gmailCallback(req, res, next) {
  const { code, state, error, format } = req.query;
  try {
    const result = await gmailService.handleGmailOAuthCallback({
      code: typeof code === 'string' ? code : '',
      state: typeof state === 'string' ? state : '',
      error: typeof error === 'string' ? error : '',
    });

    if (format === 'json') {
      return res.status(200).json({ success: true, data: result });
    }
    return res.redirect(
      `${env.FRONTEND_URL}/outreach?gmail=connected&email=${encodeURIComponent(result.gmailEmail || '')}`
    );
  } catch (err) {
    if (format === 'json') {
      return next(err);
    }
    return res.redirect(
      `${env.FRONTEND_URL}/outreach?gmail=error&errorCode=${encodeURIComponent(err.code || '')}&reason=${encodeURIComponent(err.message)}`
    );
  }
}

async function disconnectGmail(req, res, next) {
  try {
    const result = await gmailService.disconnectGmail(req.user.id);
    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  generateDraft,
  listDrafts,
  getDraft,
  updateDraft,
  validateRecipient,
  sendDraft,
  getGmailStatus,
  getGmailAuthUrl,
  gmailCallback,
  disconnectGmail,
};
