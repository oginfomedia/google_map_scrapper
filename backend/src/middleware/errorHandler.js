const { Prisma } = require('@prisma/client');
const logger = require('../config/logger');

function mapPrismaError(err) {
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      return {
        statusCode: 409,
        code: 'UNIQUE_CONSTRAINT_VIOLATION',
        message: 'A record with these unique details already exists',
      };
    }
    if (err.code === 'P2025') {
      return {
        statusCode: 404,
        code: 'RECORD_NOT_FOUND',
        message: 'Requested database record was not found',
      };
    }
    if (err.code === 'P2003') {
      return {
        statusCode: 400,
        code: 'FOREIGN_KEY_VIOLATION',
        message: 'Referenced related record does not exist',
      };
    }
  }

  if (err instanceof Prisma.PrismaClientInitializationError) {
    return {
      statusCode: 503,
      code: 'DATABASE_UNAVAILABLE',
      message: 'Database service is currently unavailable',
    };
  }

  return null;
}

function errorHandler(err, req, res, _next) {
  const mappedPrisma = mapPrismaError(err);
  const statusCode = mappedPrisma ? mappedPrisma.statusCode : err.statusCode || 500;
  const code = mappedPrisma ? mappedPrisma.code : err.code || 'INTERNAL_ERROR';
  const message = mappedPrisma
    ? mappedPrisma.message
    : statusCode >= 500 && process.env.NODE_ENV === 'production'
      ? 'An unexpected internal error occurred'
      : err.message;

  if (statusCode >= 500) {
    logger.error(err.message, { path: req.originalUrl, method: req.method, code });
  }

  res.status(statusCode).json({
    success: false,
    error: {
      code,
      message,
      ...(err.details ? { details: err.details } : {}),
    },
  });
}

module.exports = errorHandler;
