const express = require('express');
const websiteAnalysisController = require('../controllers/websiteAnalysisController');
const { requireAuth } = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');
const { analyzeWebsiteSchema } = require('../validators/websiteAnalysisValidators');

const router = express.Router();

router.use(requireAuth);

router.post('/', validate(analyzeWebsiteSchema), websiteAnalysisController.analyzeWebsite);
router.get('/:businessId', websiteAnalysisController.getWebsiteAnalysis);

module.exports = router;
