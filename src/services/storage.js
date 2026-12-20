import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { fileTypeFromBuffer, fileTypeFromFile } from 'file-type';
import { config } from '../config.js';
import { ApiError } from '../utils/errors.js';
const extensions = new Set(['.mp4', '.mov', '.webm', '.mp3', '.wav', '.m4a']);
const mimes = new Set(['video/mp4', 'video/quicktime', 'video/webm', 'audio/webm', 'audio/mpeg', 'audio/wav', 'audio/x-wav', 'audio/mp4', 'audio/x-m4a']);
const profileImageMimes = new Set(['image/jpeg', 'image/png', 'image/webp']);
await fs.mkdir(config.uploads, {
  recursive: true
});
export const storage = {
  resolve: name => path.join(config.uploads, path.basename(name)),
  remove: async name => {
    if (name) await fs.unlink(storage.resolve(name)).catch(e => {
      if (e.code !== 'ENOENT') throw e;
    });
  },
  read: name => fs.readFile(storage.resolve(name))
};
export const upload = multer({
  storage: multer.diskStorage({
    destination: config.uploads,
    filename: (req, file, cb) => cb(null, crypto.randomUUID() + path.extname(file.originalname).toLowerCase())
  }),
  limits: {
    fileSize: config.maxUpload,
    files: 1,
    fields: 10,
    fieldSize: 5000
  },
  fileFilter: (req, file, cb) => cb(extensions.has(path.extname(file.originalname).toLowerCase()) && mimes.has(file.mimetype) ? null : new ApiError(400, 'Choose an MP4, MOV, WebM, MP3, WAV or M4A recording.'), true)
}).single('media');
const profileImageUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 2 * 1024 * 1024,
    files: 1,
    fields: 0
  }
}).single('profileImage');
export function uploadProfileImage(req, res, next) {
  profileImageUpload(req, res, error => {
    if (error?.code === 'LIMIT_FILE_SIZE') return next(new ApiError(413, 'Profile picture must be 2 MB or smaller.'));
    if (error) return next(error);
    next();
  });
}
export async function inspectProfileImage(file) {
  if (!file) throw new ApiError(400, 'Choose a JPG, PNG, or WebP profile picture.');
  const detected = await fileTypeFromBuffer(file.buffer);
  if (!detected || !profileImageMimes.has(detected.mime)) throw new ApiError(400, 'Choose a valid JPG, PNG, or WebP image.');
  return {
    data: file.buffer,
    mime: detected.mime
  };
}
export async function inspectFile(file) {
  if (!file) throw new ApiError(400, 'Choose a lecture recording.');
  const detected = await fileTypeFromFile(file.path);
  const compatible = {
    '.mp4': ['video/mp4'],
    '.mov': ['video/quicktime', 'video/mp4'],
    '.webm': ['video/webm', 'audio/webm'],
    '.mp3': ['audio/mpeg'],
    '.wav': ['audio/wav', 'audio/x-wav'],
    '.m4a': ['audio/mp4', 'audio/x-m4a', 'video/mp4']
  };
  if (!detected || !mimes.has(detected.mime) || !compatible[path.extname(file.originalname).toLowerCase()]?.includes(detected.mime)) throw new ApiError(400, 'The file contents do not match a supported recording format.');
  return {
    name: file.filename,
    originalName: file.originalname,
    mime: detected.mime,
    size: file.size
  };
}
