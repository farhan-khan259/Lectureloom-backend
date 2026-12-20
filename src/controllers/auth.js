import { z } from 'zod';
import bcrypt from 'bcryptjs';
import * as service from '../services/auth.js';
import { inspectProfileImage } from '../services/storage.js';
import { ApiError } from '../utils/errors.js';
const email = z.email().max(254).transform(x => x.toLowerCase());
const password = z.string().min(10, 'Use at least 10 characters.').max(72);
export async function register(req, res) {
  const data = z.object({
    fullName: z.string().trim().min(2).max(100),
    email,
    password
  }).parse(req.body);
  res.status(201).json(service.session(res, await service.register(data)));
}
export async function login(req, res) {
  const data = z.object({
    email,
    password: z.string().max(72)
  }).parse(req.body);
  const user = await service.login(data.email, data.password);
  if (user.role === 'admin') throw new ApiError(403, 'Use the administrator sign-in page.');
  res.json(service.session(res, user));
}
export async function adminLogin(req, res) {
  const data = z.object({
    email,
    password: z.string().max(72)
  }).parse(req.body);
  const user = await service.login(data.email, data.password);
  if (user.role !== 'admin') throw new ApiError(403, 'Administrator access required.');
  res.json(service.session(res, user));
}
export async function logout(req, res) {
  req.user.tokenVersion++;
  await req.user.save();
  res.clearCookie('session', {
    path: '/'
  }).json({
    success: true
  });
}
export async function me(req, res) {
  res.json(service.publicUser(req.user));
}
export async function update(req, res) {
  const data = z.object({
    fullName: z.string().trim().min(2).max(100).optional(),
    email: email.optional(),
    onboarding: z.boolean().optional(),
    preferences: z.object({
      language: z.string().regex(/^(auto|[a-z]{2,3})$/),
      autoScroll: z.boolean(),
      speed: z.number().min(0.5).max(2)
    }).optional()
  }).parse(req.body);
  Object.assign(req.user, data);
  await req.user.save();
  res.json(service.publicUser(req.user));
}
export async function uploadProfileImage(req, res) {
  const image = await inspectProfileImage(req.file);
  req.user.profileImageData = image.data;
  req.user.profileImageMime = image.mime;
  req.user.profileImage = '/api/auth/me/profile-image';
  await req.user.save();
  res.json(service.publicUser(req.user));
}
export async function profileImage(req, res) {
  const user = await req.user.constructor.findById(req.user.id).select('+profileImageData +profileImageMime');
  if (!user?.profileImageData || !user.profileImageMime) throw new ApiError(404, 'No profile picture is set.');
  res.type(user.profileImageMime).set('Cache-Control', 'private, no-store').send(user.profileImageData);
}
export async function removeProfileImage(req, res) {
  const user = await req.user.constructor.findByIdAndUpdate(req.user.id, {
    $set: {
      profileImage: ''
    },
    $unset: {
      profileImageData: 1,
      profileImageMime: 1
    }
  }, {
    new: true
  });
  res.json(service.publicUser(user));
}
export async function changePassword(req, res) {
  const data = z.object({
    currentPassword: z.string(),
    password
  }).parse(req.body);
  const user = await req.user.constructor.findById(req.user.id).select('+password');
  if (!(await bcrypt.compare(data.currentPassword, user.password))) throw new ApiError(400, 'Current password is incorrect.');
  user.password = await bcrypt.hash(data.password, 12);
  user.tokenVersion++;
  await user.save();
  res.json(service.session(res, user));
}
export async function forgot(req, res) {
  await service.forgot(email.parse(req.body.email));
  res.json({
    message: 'If this email has an account, a reset link has been sent.'
  });
}
export async function reset(req, res) {
  const data = z.object({
    token: z.string().length(64),
    password
  }).parse(req.body);
  await service.reset(data.token, data.password);
  res.json({
    success: true
  });
}
