const { env } = require('./config/env');
const logger = require('./config/logger');
const app = require('./app');

const server = app.listen(env.PORT, () => {
  logger.info(`MapLead AI backend listening on port ${env.PORT}`);
});

function shutdown(signal) {
  logger.info(`Received ${signal}, shutting down gracefully`);
  server.close(() => {
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
