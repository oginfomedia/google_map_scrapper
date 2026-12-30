const express = require('express');
const healthRoutes = require('./healthRoutes');
const authRoutes = require('./authRoutes');
const searchJobRoutes = require('./searchJobRoutes');
const businessRoutes = require('./businessRoutes');
const websiteAnalysisRoutes = require('./websiteAnalysisRoutes');
const leadRoutes = require('./leadRoutes');
const analyticsRoutes = require('./analyticsRoutes');
const settingsRoutes = require('./settingsRoutes');
const workflowRoutes = require('./workflowRoutes');
const outreachRoutes = require('./outreachRoutes');
const followUpRoutes = require('./followUpRoutes');
const activityRoutes = require('./activityRoutes');

const router = express.Router();

router.use('/health', healthRoutes);
router.use('/auth', authRoutes);
router.use('/search-jobs', searchJobRoutes);
router.use('/businesses', businessRoutes);
router.use('/website-analysis', websiteAnalysisRoutes);
router.use('/leads', leadRoutes);
router.use('/analytics', analyticsRoutes);
router.use('/settings', settingsRoutes);
router.use('/workflows', workflowRoutes);
router.use('/outreach', outreachRoutes);
router.use('/follow-ups', followUpRoutes);
router.use('/activities', activityRoutes);

module.exports = router;
