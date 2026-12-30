const settingsService = require('../services/settingsService');

async function getIntegrations(req, res, next) {
  try {
    const data = await settingsService.getIntegrationsStatus(req.user.id);
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getIntegrations,
};
