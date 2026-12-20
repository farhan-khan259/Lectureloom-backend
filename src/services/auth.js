import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import { User } from '../models/index.js';
import { config } from '../config.js';
import { ApiError } from '../utils/errors.js';
export const publicUser = u => {
  const {
    password,
    resetHash,
    resetExpires,
    tokenVersion,
    profileImageData,
    profileImageMime,
    ...safe
  } = u.toObject();
  return safe;
};
export function session(res, user) {
  const token = jwt.sign({
    sub: user.id,
    v: user.tokenVersion
  }, config.secret, {
    expiresIn: config.tokenAge
  });
  const expires = new Date(jwt.decode(token).exp * 1000);
  res.cookie('session', token, {
    httpOnly: true,
    secure: config.production,
    sameSite: 'lax',
    expires,
    path: '/'
  });
  return publicUser(user);
}
export async function register(data) {
  return User.create({
    ...data,
    password: await bcrypt.hash(data.password, 12)
  });
}
export async function login(email, password) {
  const user = await User.findOne({
    email
  }).select('+password');
  if (!user || !(await bcrypt.compare(password, user.password)) || user.disabled) throw new ApiError(401, 'Email or password is incorrect.');
  return user;
}
export function createPasswordResetEmail(name, resetUrl) {
  const greeting = (name || 'there').replace(/[\r\n]+/g, ' ').trim() || 'there';
  const escapeHtml = value => value.replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[character]);
  const safeGreeting = escapeHtml(greeting);
  const safeResetUrl = escapeHtml(resetUrl);
  return {
    subject: 'Reset your Lectureloom password',
    text: `Hi ${greeting},\n\nWe received a request to reset your Lectureloom password. Use this link within one hour:\n${resetUrl}\n\nIf you did not request a password reset, you can safely ignore this email.`,
    html: `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f4f2fa;color:#29263a;font-family:Arial,Helvetica,sans-serif;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;">Your secure Lectureloom password reset link is inside.</div>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f4f2fa;padding:36px 16px;">
    <tr><td align="center">
      <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden;">
        <tr><td style="background:#292342;padding:24px 36px;">
          <div style="color:#ffffff;font-size:21px;font-weight:700;letter-spacing:-0.5px;">lectureloom<span style="color:#a99bff;">.</span></div>
        </td></tr>
        <tr><td style="padding:40px 36px 24px;">
          <div style="margin-bottom:18px;color:#6857df;font-size:11px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;">ACCOUNT SECURITY</div>
          <h1 style="margin:0 0 18px;color:#29263a;font-size:28px;line-height:1.25;letter-spacing:-0.7px;">Reset your password</h1>
          <p style="margin:0 0 14px;color:#514e60;font-size:16px;line-height:1.65;">Hi ${safeGreeting},</p>
          <p style="margin:0 0 26px;color:#514e60;font-size:16px;line-height:1.65;">We received a request to reset your Lectureloom password. Use the secure link below to choose a new one.</p>
          <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:0 0 26px;">
            <tr><td align="center" bgcolor="#6554df" style="border-radius:8px;">
              <a href="${safeResetUrl}" style="display:inline-block;padding:14px 24px;border:1px solid #6554df;border-radius:8px;color:#ffffff;font-size:15px;font-weight:700;text-decoration:none;">Reset my password</a>
            </td></tr>
          </table>
          <p style="margin:0 0 8px;color:#777386;font-size:13px;line-height:1.6;">This link expires in <strong style="color:#514e60;">1 hour</strong> and can only be used once.</p>
          <p style="margin:0;color:#777386;font-size:13px;line-height:1.6;">If the button doesn't work, copy and paste this address into your browser:</p>
          <p style="margin:8px 0 0;word-break:break-all;font-size:12px;line-height:1.6;"><a href="${safeResetUrl}" style="color:#6554df;">${safeResetUrl}</a></p>
        </td></tr>
        <tr><td style="padding:0 36px;"><div style="height:1px;background:#eeedf3;"></div></td></tr>
        <tr><td style="padding:22px 36px 30px;">
          <p style="margin:0 0 8px;color:#777386;font-size:13px;line-height:1.6;">If you didn't ask to reset your password, you can safely ignore this email. Your password won't change.</p>
          <p style="margin:16px 0 0;color:#9996a6;font-size:12px;">Lectureloom · A little clearer.</p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`
  };
}
export async function forgot(email) {
  if (!process.env.SMTP_HOST) throw new ApiError(503, 'Password reset email is not configured. Contact your administrator.');
  const user = await User.findOne({
    email
  });
  if (!user) return;
  const token = crypto.randomBytes(32).toString('hex');
  user.resetHash = crypto.createHash('sha256').update(token).digest('hex');
  user.resetExpires = new Date(Date.now() + 3600000);
  await user.save();
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_PORT === '465',
    auth: process.env.SMTP_USER ? {
      user: process.env.SMTP_USER,
      pass: process.env.SMTP_PASS
    } : undefined
  });
  const message = createPasswordResetEmail(user.fullName, `${config.frontend}/reset-password?token=${token}`);
  await transport.sendMail({
    from: process.env.SMTP_FROM,
    to: user.email,
    ...message
  });
}
export async function reset(token, password) {
  const user = await User.findOne({
    resetHash: crypto.createHash('sha256').update(token).digest('hex'),
    resetExpires: {
      $gt: new Date()
    }
  });
  if (!user) throw new ApiError(400, 'This reset link has expired or is invalid.');
  user.password = await bcrypt.hash(password, 12);
  user.resetHash = undefined;
  user.resetExpires = undefined;
  user.tokenVersion++;
  await user.save();
}
