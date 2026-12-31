const activityService = require('../services/activityService');

async function listActivities(req, res, next) {
  try {
    const data = await activityService.syncAndListActivities(req.user.id, req.query);
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return next(error);
  }
}

async function markAsRead(req, res, next) {
  try {
    const notification = await activityService.markActivityRead(req.user.id, req.params.id);
    return res.status(200).json({ success: true, data: { notification } });
  } catch (error) {
    return next(error);
  }
}

async function markAllAsRead(req, res, next) {
  try {
    const category = req.query?.category || req.body?.category || '';
    const data = await activityService.markAllActivitiesRead(req.user.id, { category });
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  listActivities,
  markAsRead,
  markAllAsRead,
};
