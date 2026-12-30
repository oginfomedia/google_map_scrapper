const express = require('express');
const analyticsController = require('../controllers/analyticsController');
const { requireAuth } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(requireAuth);

router.get('/overview', analyticsController.getOverview);
router.get('/leads', analyticsController.getLeads);
router.get('/websites', analyticsController.getWebsites);

module.exports = router;
