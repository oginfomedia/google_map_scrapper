const websiteAnalysisService = require('../services/websiteAnalysisService');

async function analyzeWebsite(req, res, next) {
  try {
    if (req.body.async) {
      const queuedResult = await websiteAnalysisService.enqueueWebsiteAnalysis(
        req.user.id,
        req.body
      );
      return res.status(202).json({
        success: true,
        data: queuedResult,
      });
    }

    const result = await websiteAnalysisService.analyzeBusinessWebsite(
      req.user.id,
      req.body.businessId,
      {
        useAi: req.body.useAi,
        checkBrokenLinks: req.body.checkBrokenLinks,
      }
    );

    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}

async function getWebsiteAnalysis(req, res, next) {
  try {
    const result = await websiteAnalysisService.getWebsiteAnalysisByBusinessId(
      req.user.id,
      req.params.businessId
    );
    return res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  analyzeWebsite,
  getWebsiteAnalysis,
};
