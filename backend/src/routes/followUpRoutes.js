const express = require('express');
const followUpController = require('../controllers/followUpController');
const { requireAuth } = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');
const {
  createFollowUpSchema,
  listFollowUpsQuerySchema,
  updateFollowUpSchema,
} = require('../validators/followUpValidators');

const router = express.Router();

router.use(requireAuth);

router.post('/', validate(createFollowUpSchema), followUpController.createFollowUp);
router.get('/', validate(listFollowUpsQuerySchema, 'query'), followUpController.listFollowUps);
router.patch('/:id', validate(updateFollowUpSchema), followUpController.updateFollowUp);
router.delete('/:id', followUpController.deleteFollowUp);

module.exports = router;
