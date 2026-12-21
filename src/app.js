import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import rateLimit from 'express-rate-limit';
import mongoose from 'mongoose';
import { ApiError } from './utils/errors.js';
import { config } from './config.js';
import { router } from './routes/index.js';
import { originGuard } from './middleware/auth.js';
export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', config.trustProxy);
app.use(helmet());
app.use(cors({
  origin(origin, callback) {
    callback(null, !origin || config.frontendOrigins.includes(origin));
  },
  credentials: true
}));
app.use(originGuard);
app.use(express.json({
  limit: '64kb'
}));
app.use(cookieParser());
app.use('/api', rateLimit({
  windowMs: 60000,
  limit: 300,
  standardHeaders: 'draft-8',
  legacyHeaders: false
}));
app.get('/api/health', (req, res) => res.status(mongoose.connection.readyState === 1 ? 200 : 503).json({
  status: mongoose.connection.readyState === 1 ? 'ok' : 'database unavailable'
}));
app.use('/api', router);
app.use((req, res) => res.status(404).json({
  success: false,
  message: 'Endpoint not found.',
  code: 'NOT_FOUND'
}));
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  let status = err.status || 500;
  let message = err.message;
  if (err.name === 'ZodError') {
    status = 400;
    message = err.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ');
  }
  if (err.name === 'CastError') {
    status = 400;
    message = 'Invalid record ID.';
  }
  if (err.code === 11000) {
    status = 409;
    message = 'That record already exists.';
  }
  if (err.code === 'LIMIT_FILE_SIZE') {
    status = 413;
    message = 'Recording exceeds the upload limit.';
  }
  if (status >= 500 && !(err instanceof ApiError)) {
    console.error(err);
    message = 'The service could not complete this request. Please try again.';
  }
  res.status(status).json({
    success: false,
    message,
    code: typeof err.code === 'string' ? err.code : 'REQUEST_FAILED'
  });
});
