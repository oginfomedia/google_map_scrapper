const searchJobService = require('../services/searchJobService');

async function createSearchJob(req, res, next) {
  try {
    const searchJob = await searchJobService.createSearchJob(req.user.id, req.body);
    res.status(201).json({
      success: true,
      data: { searchJob },
    });
  } catch (error) {
    next(error);
  }
}

async function listSearchJobs(req, res, next) {
  try {
    const result = await searchJobService.listSearchJobs(req.user.id, req.query);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

async function getSearchJob(req, res, next) {
  try {
    const searchJob = await searchJobService.getSearchJobById(req.user.id, req.params.id);
    res.status(200).json({
      success: true,
      data: { searchJob },
    });
  } catch (error) {
    next(error);
  }
}

async function retrySearchJob(req, res, next) {
  try {
    const result = await searchJobService.retrySearchJob(req.user.id, req.params.id);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

async function cancelSearchJob(req, res, next) {
  try {
    const result = await searchJobService.cancelSearchJob(req.user.id, req.params.id);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (error) {
    next(error);
  }
}

async function getSearchOptions(req, res, next) {
  try {
    const options = searchJobService.getSearchOptions();
    res.status(200).json({
      success: true,
      data: options,
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  createSearchJob,
  listSearchJobs,
  getSearchJob,
  retrySearchJob,
  cancelSearchJob,
  getSearchOptions,
};
