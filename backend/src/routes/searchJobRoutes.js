const express = require('express');
const searchJobController = require('../controllers/searchJobController');
const { requireAuth } = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');
const {
  createSearchJobSchema,
  listSearchJobsQuerySchema,
} = require('../validators/searchJobValidators');

const router = express.Router();

router.use(requireAuth);

router.get('/options', searchJobController.getSearchOptions);
router.post('/', validate(createSearchJobSchema), searchJobController.createSearchJob);
router.get('/', validate(listSearchJobsQuerySchema, 'query'), searchJobController.listSearchJobs);
router.get('/:id', searchJobController.getSearchJob);
router.post('/:id/retry', searchJobController.retrySearchJob);
router.post('/:id/cancel', searchJobController.cancelSearchJob);

module.exports = router;
