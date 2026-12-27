const config = {
  port: Number(process.env.PORT || 3000),
  mongoUri: process.env.MONGO_URI || 'mongodb://localhost:27017/clouddeploy',
  nodeEnv: process.env.NODE_ENV || 'development'
};

if (!Number.isInteger(config.port) || config.port < 1 || config.port > 65535) {
  throw new Error('PORT must be a valid port number');
}
if (!config.mongoUri.startsWith('mongodb://') && !config.mongoUri.startsWith('mongodb+srv://')) {
  throw new Error('MONGO_URI must be a MongoDB connection string');
}

module.exports = config;
