const followUpService = require('../services/followUpService');

async function createFollowUp(req, res, next) {
  try {
    const followUp = await followUpService.createFollowUp(req.user.id, req.body);
    return res.status(201).json({ success: true, data: { followUp } });
  } catch (error) {
    return next(error);
  }
}

async function listFollowUps(req, res, next) {
  try {
    const data = await followUpService.listFollowUps(req.user.id, req.query);
    return res.status(200).json({ success: true, data });
  } catch (error) {
    return next(error);
  }
}

async function updateFollowUp(req, res, next) {
  try {
    const followUp = await followUpService.updateFollowUp(req.user.id, req.params.id, req.body);
    return res.status(200).json({ success: true, data: { followUp } });
  } catch (error) {
    return next(error);
  }
}

async function deleteFollowUp(req, res, next) {
  try {
    const result = await followUpService.deleteFollowUp(req.user.id, req.params.id);
    return res.status(200).json({ success: true, data: result });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  createFollowUp,
  listFollowUps,
  updateFollowUp,
  deleteFollowUp,
};
