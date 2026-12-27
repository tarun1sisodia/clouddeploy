db = db.getSiblingDB('clouddeploy');
db.createUser({
  user: process.env.MONGO_APP_USER,
  pwd: process.env.MONGO_APP_PASSWORD,
  roles: [{ role: 'readWrite', db: 'clouddeploy' }]
});
