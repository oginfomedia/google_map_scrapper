const express = require('express');
const activityController = require('../controllers/activityController');
const { requireAuth } = require('../middleware/authMiddleware');

const router = express.Router();

router.use(requireAuth);

router.get('/', activityController.listActivities);
router.patch('/read-all', activityController.markAllAsRead);
router.patch('/:id/read', activityController.markAsRead);

module.exports = router;
