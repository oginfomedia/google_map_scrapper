const AppError = require('../utils/AppError');

/**
 * Validates req[source] against a Zod schema and replaces it with parsed output.
 */
function validate(schema, source = 'body') {
  return (req, _res, next) => {
    const result = schema.safeParse(req[source]);
    if (!result.success) {
      const details = result.error.issues.map((issue) => ({
        field: issue.path.join('.') || source,
        message: issue.message,
      }));
      return next(new AppError('Validation failed', 400, 'VALIDATION_ERROR', details));
    }
    req[source] = result.data;
    return next();
  };
}

module.exports = validate;
