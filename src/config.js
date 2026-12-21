import 'dotenv/config';
import path from 'node:path';
export const config = {
  host: process.env.HOST || '127.0.0.1',
  port: Number(process.env.PORT || 4000),
  mongo: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/lectureloom',
  secret: process.env.JWT_SECRET,
  tokenAge: process.env.JWT_EXPIRES_IN || '7d',
  frontend: process.env.FRONTEND_URL || 'http://localhost:5173',
  // Comma-separated origins are explicit; credentials are never allowed from
  // an arbitrary browser origin.
  frontendOrigins: (process.env.FRONTEND_ORIGINS || process.env.FRONTEND_URL || 'http://localhost:5173').split(',').map(value => value.trim()).filter(Boolean),
  production: process.env.NODE_ENV === 'production',
  // Enable only behind the known single reverse proxy used by Compose.
  trustProxy: process.env.TRUST_PROXY === '1' ? 1 : false,
  uploads: path.resolve(process.env.UPLOAD_DIR || './uploads'),
  maxUpload: Number(process.env.MAX_UPLOAD_SIZE || 524288000),
  ai: process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000',
  aiKey: process.env.AI_SERVICE_KEY
};
export function validateConfig() {
  if (!config.secret || config.secret.length < 32 || config.secret.startsWith('replace-')) throw new Error('Set JWT_SECRET to a random value of at least 32 characters.');
  if (!config.aiKey || config.aiKey.startsWith('replace-')) throw new Error('Set AI_SERVICE_KEY to the same random value in backend and AI service.');
}
