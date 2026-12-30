const analyticsService = require('../services/analyticsService');

async function getOverview(req, res, next) {
  try {
    const data = await analyticsService.getOverviewAnalytics(req.user.id);
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

async function getLeads(req, res, next) {
  try {
    const data = await analyticsService.getLeadsAnalytics(req.user.id);
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

async function getWebsites(req, res, next) {
  try {
    const data = await analyticsService.getWebsitesAnalytics(req.user.id);
    res.status(200).json({ success: true, data });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getOverview,
  getLeads,
  getWebsites,
};
