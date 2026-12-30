const businessService = require('../services/businessService');

async function listBusinesses(req, res, next) {
  try {
    const result = await businessService.listBusinesses(req.user.id, req.query);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

async function getBusiness(req, res, next) {
  try {
    const business = await businessService.getBusinessById(req.user.id, req.params.id);
    res.status(200).json({
      success: true,
      data: { business },
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  listBusinesses,
  getBusiness,
};
