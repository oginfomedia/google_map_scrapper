const express = require('express');
const outreachController = require('../controllers/outreachController');
const { requireAuth } = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');
const {
  generateOutreachSchema,
  listDraftsQuerySchema,
  updateDraftSchema,
  validateRecipientSchema,
  sendDraftSchema,
} = require('../validators/outreachValidators');

const router = express.Router();

// Google OAuth callback redirects directly from accounts.google.com and verifies signed state JWT
router.get('/gmail/callback', outreachController.gmailCallback);

router.use(requireAuth);

router.get('/gmail/status', outreachController.getGmailStatus);
router.get('/gmail/auth-url', outreachController.getGmailAuthUrl);
router.post('/gmail/disconnect', outreachController.disconnectGmail);

router.post('/generate', validate(generateOutreachSchema), outreachController.generateDraft);
router.get('/drafts', validate(listDraftsQuerySchema, 'query'), outreachController.listDrafts);
router.get('/drafts/:id', outreachController.getDraft);
router.patch('/drafts/:id', validate(updateDraftSchema), outreachController.updateDraft);
router.post('/drafts/:id/recipient', validate(validateRecipientSchema), outreachController.validateRecipient);
router.post('/drafts/:id/send', validate(sendDraftSchema), outreachController.sendDraft);

module.exports = router;
