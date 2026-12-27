require('dotenv').config();
const app = require('./app');
const config = require('./config');
const { connectDb, disconnectDb } = require('./db');

let server;

async function start() {
  await connectDb();
  server = app.listen(config.port, () => {
    console.log(JSON.stringify({
      level: 'info', msg: 'CloudDeploy running', port: config.port, env: config.nodeEnv
    }));
  });
}

async function shutdown(signal) {
  console.log(JSON.stringify({ level: 'info', msg: 'Shutting down', signal }));
  if (server) await new Promise((resolve) => server.close(resolve));
  await disconnectDb();
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

start().catch((err) => {
  console.error(JSON.stringify({ level: 'error', msg: 'Startup failed', error: err.message }));
  process.exit(1);
});
