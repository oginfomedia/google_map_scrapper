const express = require('express');
const businessController = require('../controllers/businessController');
const { requireAuth } = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');
const { listBusinessesQuerySchema } = require('../validators/searchJobValidators');

const router = express.Router();

router.use(requireAuth);

router.get('/', validate(listBusinessesQuerySchema, 'query'), businessController.listBusinesses);
router.get('/:id', businessController.getBusiness);

module.exports = router;
