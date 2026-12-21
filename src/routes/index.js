import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { auth, admin, student } from '../middleware/auth.js';
import { validate, courseSchema, id } from '../middleware/validate.js';
import { upload, uploadProfileImage } from '../services/storage.js';
import * as account from '../controllers/auth.js';
import * as courses from '../controllers/courses.js';
import * as lectures from '../controllers/lectures.js';
import * as study from '../controllers/study.js';
import * as system from '../controllers/admin.js';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);

export const router = Router();
router.param('id', (req, res, next, value) => {
  try {
    id.parse(value);
    next();
  } catch (e) {
    next(e);
  }
});
const authLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false
});
router.post('/auth/register', authLimit, account.register);
router.post('/auth/login', authLimit, account.login);
router.post('/auth/admin-login', authLimit, account.adminLogin);
router.post('/auth/forgot-password', authLimit, account.forgot);
router.post('/auth/reset-password', authLimit, account.reset);
router.use(auth);
router.get('/auth/me', account.me);
router.get('/auth/me/profile-image', account.profileImage);
router.post('/auth/me/profile-image', uploadProfileImage, account.uploadProfileImage);
router.delete('/auth/me/profile-image', account.removeProfileImage);
router.put('/auth/me', account.update);
router.post('/auth/logout', account.logout);
router.post('/auth/change-password', account.changePassword);
router.get('/admin', admin, system.overview);
router.patch('/admin/users/:id', admin, system.disable);
router.post('/admin/jobs/:id/retry', admin, system.retry);
router.delete('/admin/lectures/:id', admin, system.remove);
router.use(student);
router.route('/courses').get(courses.list).post(validate(courseSchema), courses.create);
router.route('/courses/:id').get(courses.get).put(validate(courseSchema), courses.update).delete(courses.remove);
router.route('/lectures').get(lectures.list).post(upload, lectures.create);
router.route('/lectures/:id').get(lectures.get).delete(lectures.remove);
router.get('/lectures/:id/media', lectures.media);
router.get('/lectures/:id/status', lectures.status);
router.post('/lectures/:id/retry', lectures.retry);
router.post('/lectures/:id/cancel', lectures.cancel);
router.get('/lectures/:id/transcript', lectures.transcript);
router.get('/lectures/:id/transcript/download', lectures.downloadTranscript);
router.get('/lectures/:id/notes', lectures.notes);
router.post('/lectures/:id/notes/regenerate', lectures.regenerateNotes);
router.get('/lectures/:id/quiz', lectures.quiz);
router.post('/lectures/:id/quiz/generate', lectures.generateQuiz);
router.get('/lectures/:id/flashcards', lectures.flashcards);
router.post('/lectures/:id/study', rateLimit({
  windowMs: 60000,
  limit: 4
}), lectures.study);
router.get('/quizzes', study.quizzes);
router.get('/quizzes/:id', study.getQuiz);
router.post('/quizzes/:id/submit', study.submit);
router.get('/attempts', study.attempts);
router.get('/attempts/:id', study.attempt);
router.get('/flashcards', study.cards);
router.post('/flashcards/:id/review', study.review);
router.get('/progress', study.progress);
router.get('/progress/course/:courseId', study.progress);
router.get('/search', study.search);
