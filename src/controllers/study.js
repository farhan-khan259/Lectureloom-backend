import { z } from 'zod';
import { Quiz, QuizAttempt, Flashcard, Course, Lecture } from '../models/index.js';
import * as service from '../services/learning.js';
export async function quizzes(req, res) {
  // Regeneration supersedes the active quiz. Historical quiz documents remain
  // available through their attempts, but are not presented as current work.
  const quizIds = await Lecture.find({ user: req.user._id, quiz: { $ne: null } }).distinct('quiz');
  const quizzes = await Quiz.find({
    user: req.user._id,
    _id: { $in: quizIds }
  }).populate('lecture', 'title').sort({
    createdAt: -1
  });
  res.json(quizzes.map(q => ({
    ...service.safeQuiz(q),
    createdAt: q.createdAt
  })));
}
export async function getQuiz(req, res) {
  res.json(service.safeQuiz(await service.owned(Quiz, req.params.id, req.user)));
}
export async function submit(req, res) {
  const data = z.object({
    answers: z.array(z.number().int()).max(20),
    duration: z.number().int().min(0).max(86400)
  }).parse(req.body);
  res.status(201).json(await service.submitQuiz(await service.owned(Quiz, req.params.id, req.user), req.user, data.answers, data.duration));
}
export async function attempts(req, res) {
  res.json(await QuizAttempt.find({
    user: req.user._id
  }).populate('lecture', 'title').sort({
    submittedAt: -1
  }).limit(200));
}
export async function attempt(req, res) {
  const attempt = await service.owned(QuizAttempt, req.params.id, req.user);
  await attempt.populate('quiz');
  await attempt.populate('lecture', 'title');
  res.json(attempt);
}
export async function cards(req, res) {
  res.json(await Flashcard.find({
    user: req.user._id
  }).populate('lecture', 'title').sort({
    reviewedAt: 1
  }).limit(500));
}
export async function review(req, res) {
  const card = await service.owned(Flashcard, req.params.id, req.user);
  card.known = z.boolean().parse(req.body.known);
  card.reviews++;
  card.reviewedAt = new Date();
  res.json(await card.save());
}
export async function progress(req, res) {
  if (req.params.courseId) await service.owned(Course, req.params.courseId, req.user);
  res.json(await service.progress(req.user, req.params.courseId));
}
export async function search(req, res) {
  res.json(await service.search(req.user, z.string().trim().min(2).max(120).parse(req.query.q)));
}
