import mongoose from 'mongoose';
import { app } from './src/app.js';
import { config, validateConfig } from './src/config.js';
validateConfig();
await mongoose.connect(config.mongo, {
  serverSelectionTimeoutMS: 10000
});
const server = app.listen(config.port, config.host, () => console.log(`Lectureloom API listening on ${config.host}:${config.port}`));
async function shutdown() {
  server.close();
  await mongoose.disconnect();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
