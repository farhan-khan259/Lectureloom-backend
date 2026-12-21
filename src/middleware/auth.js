import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { User } from '../models/index.js';
import { ApiError } from '../utils/errors.js';
export async function auth(req, res, next) {
  try {
    const token = req.cookies.session || req.headers.authorization?.replace(/^Bearer /, '');
    const decoded = jwt.verify(token || '', config.secret);
    const user = await User.findById(decoded.sub);
    if (!user || user.disabled || user.tokenVersion !== decoded.v) throw new Error();
    req.user = user;
    next();
  } catch {
    next(new ApiError(401, 'Please sign in to continue.', 'UNAUTHORIZED'));
  }
}
export function admin(req, res, next) {
  if (req.user.role !== 'admin') return next(new ApiError(403, 'Administrator access required.'));
  next();
}
export function student(req, res, next) {
  if (req.user.role !== 'student') return next(new ApiError(403, 'Student workspace access required.'));
  next();
}
export function originGuard(req, res, next) {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers.origin && !config.frontendOrigins.includes(req.headers.origin)) return next(new ApiError(403, 'Request origin is not allowed.'));
  next();
}
