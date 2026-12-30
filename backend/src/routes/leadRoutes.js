const express = require('express');
const leadController = require('../controllers/leadController');
const { requireAuth } = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');
const { listLeadsQuerySchema, updateLeadSchema } = require('../validators/leadValidators');

const router = express.Router();

router.use(requireAuth);

router.get('/', validate(listLeadsQuerySchema, 'query'), leadController.listLeads);
router.get('/export', validate(listLeadsQuerySchema, 'query'), leadController.exportLeads);
router.get('/:id', leadController.getLead);
router.patch('/:id', validate(updateLeadSchema), leadController.updateLead);
router.delete('/:id', leadController.deleteLead);

module.exports = router;
