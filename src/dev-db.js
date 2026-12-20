// Local-development convenience; production uses a managed MongoDB deployment.
import { MongoMemoryServer } from 'mongodb-memory-server';
import fs from 'node:fs/promises';
import path from 'node:path';
const data = path.resolve('.local-data');
await fs.mkdir(data, {
  recursive: true
});
const db = await MongoMemoryServer.create({
  binary: {
    version: '7.0.14',
    ...(process.env.MONGOMS_DOWNLOAD_DIR ? {
      downloadDir: process.env.MONGOMS_DOWNLOAD_DIR
    } : {})
  },
  instance: {
    port: 27017,
    dbPath: data,
    storageEngine: 'wiredTiger',
    dbName: 'lectureloom'
  }
});
console.log('Local development MongoDB is running on port 27017. Data persists in backend/.local-data.');
process.on('SIGINT', async () => {
  await db.stop({
    doCleanup: false
  });
  process.exit(0);
});
process.on('SIGTERM', async () => {
  await db.stop({
    doCleanup: false
  });
  process.exit(0);
});
setInterval(() => {}, 60000);
