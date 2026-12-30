const { prisma } = require('../config/prisma');
const AppError = require('../utils/AppError');

async function getWorkflow(req, res, next) {
  try {
    const { id } = req.params;
    const userId = req.user.id;

    // Look up either a single WorkflowExecution by id or all executions for a SearchJob id
    const execution = await prisma.workflowExecution.findFirst({
      where: { id, userId },
    });

    if (execution) {
      return res.status(200).json({
        success: true,
        data: { workflow: execution },
      });
    }

    const searchJob = await prisma.searchJob.findFirst({
      where: { id, userId },
      include: {
        workflowExecutions: {
          orderBy: { createdAt: 'asc' },
        },
      },
    });

    if (!searchJob) {
      return next(new AppError('Workflow execution not found', 404, 'WORKFLOW_NOT_FOUND'));
    }

    return res.status(200).json({
      success: true,
      data: {
        searchJobId: searchJob.id,
        status: searchJob.status,
        executions: searchJob.workflowExecutions,
      },
    });
  } catch (error) {
    return next(error);
  }
}

module.exports = {
  getWorkflow,
};
