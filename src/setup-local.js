import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import path from 'node:path';
const backend = path.resolve('.env');
const ai = path.resolve('../ai-service/.env');
const key = crypto.randomBytes(32).toString('hex');
try {
  await fs.access(backend);
  throw new Error('backend/.env already exists. Preserve it and configure the matching AI key manually.');
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
}
try {
  await fs.access(ai);
  throw new Error('ai-service/.env already exists. Preserve it and configure manually.');
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
}
let b = await fs.readFile('.env.example', 'utf8');
let a = await fs.readFile('../ai-service/.env.example', 'utf8');
b = b.replace('replace-with-at-least-32-random-characters', crypto.randomBytes(48).toString('hex')).replace('replace-with-a-random-service-key', key);
a = a.replace('replace-with-the-same-key-as-backend', key);
await fs.writeFile(backend, b, {
  flag: 'wx'
});
await fs.writeFile(ai, a, {
  flag: 'wx'
});
console.log('Local configuration created with new random secrets. Values were not printed. Open http://localhost:5173 after starting services.');
