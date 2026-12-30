const leadService = require('../services/leadService');

async function listLeads(req, res, next) {
  try {
    const result = await leadService.listLeads(req.user.id, req.query);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

async function getLead(req, res, next) {
  try {
    const lead = await leadService.getLeadById(req.user.id, req.params.id);
    res.status(200).json({
      success: true,
      data: { lead },
    });
  } catch (error) {
    next(error);
  }
}

async function updateLead(req, res, next) {
  try {
    const lead = await leadService.updateLead(req.user.id, req.params.id, req.body);
    res.status(200).json({
      success: true,
      data: { lead },
    });
  } catch (error) {
    next(error);
  }
}

async function deleteLead(req, res, next) {
  try {
    const result = await leadService.deleteLead(req.user.id, req.params.id);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

async function exportLeads(req, res, next) {
  try {
    const { csv, filename } = await leadService.exportLeadsCsv(req.user.id, req.query);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.status(200).send(csv);
  } catch (error) {
    next(error);
  }
}

module.exports = {
  listLeads,
  getLead,
  updateLead,
  deleteLead,
  exportLeads,
};
