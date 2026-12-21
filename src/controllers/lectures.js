import { z } from 'zod';
import { Course, Lecture, Transcript, GeneratedNotes, Quiz, Flashcard, ProcessingJob, StudyEvent } from '../models/index.js';
import { owned, enqueue, removeLecture, safeQuiz } from '../services/learning.js';
import { lectureSchema, quizOptions, id } from '../middleware/validate.js';
import { inspectFile, storage } from '../services/storage.js';
import { ApiError, must } from '../utils/errors.js';
export async function list(req, res) {
  const filter = {
    user: req.user._id
  };
  if (req.query.course) filter.course = id.parse(req.query.course);
  res.json(await Lecture.find(filter).populate('course', 'name color code').sort({
    createdAt: -1
  }).limit(500));
}
export async function create(req, res) {
  try {
    const data = lectureSchema.parse(req.body);
    await owned(Course, data.course, req.user);
    const file = await inspectFile(req.file);
    const lecture = await Lecture.create({
      ...data,
      user: req.user._id,
      file,
      options: {
        quizSize: data.quizSize,
        difficulty: data.difficulty
      }
    });
    try {
      await enqueue(lecture);
    } catch (e) {
      await lecture.deleteOne();
      throw e;
    }
    res.status(201).json(lecture);
  } catch (e) {
    if (req.file) await storage.remove(req.file.filename);
    throw e;
  }
}
export async function get(req, res) {
  const lecture = await owned(Lecture, req.params.id, req.user);
  await lecture.populate('course', 'name color');
  res.json(lecture);
}
export async function remove(req, res) {
  await removeLecture(await owned(Lecture, req.params.id, req.user));
  res.json({
    success: true
  });
}
export async function media(req, res, next) {
  const lecture = await owned(Lecture, req.params.id, req.user);
  res.type(lecture.file.mime);
  res.set('Cache-Control', 'private, no-store');
  res.sendFile(storage.resolve(lecture.file.name), e => {
    // Seeking or leaving the workspace legitimately closes a streamed media
    // response. Do not surface that expected client disconnect as a server
    // error, while retaining real pre-header file delivery failures.
    if (e && !res.headersSent && !req.destroyed && e.code !== 'ECONNABORTED') next(e);
  });
}
export async function status(req, res) {
  await owned(Lecture, req.params.id, req.user);
  res.json(must(await ProcessingJob.findOne({
    lecture: req.params.id
  })));
}
export async function retry(req, res) {
  const lecture = await owned(Lecture, req.params.id, req.user);
  const job = await ProcessingJob.findOne({
    lecture: lecture.id
  });
  res.status(202).json(await enqueue(lecture, job?.kind || 'all', job?.options || {}));
}
export async function cancel(req, res) {
  const lecture = await owned(Lecture, req.params.id, req.user);
  const job = await ProcessingJob.findOneAndUpdate({
    lecture: lecture.id,
    status: {
      $in: ['queued', 'running']
    }
  }, {
    status: 'cancelled',
    leaseToken: null
  }, {
    new: true
  });
  if (!job) throw new ApiError(409, 'This job is no longer processing.');
  lecture.processingStatus = 'cancelled';
  await lecture.save();
  res.json(job);
}
export async function transcript(req, res) {
  await owned(Lecture, req.params.id, req.user);
  res.json(must(await Transcript.findOne({
    lecture: req.params.id
  })));
}
export async function downloadTranscript(req, res) {
  const lecture = await owned(Lecture, req.params.id, req.user);
  const transcript = must(await Transcript.findOne({
    lecture: lecture.id
  }));
  const name = (lecture.title || 'lecture').replace(/[^a-z0-9._-]+/gi, '-').replace(/^-+|-+$/g, '').slice(0, 100) || 'lecture';
  const body = transcript.segments.map(segment => `[${formatTimestamp(segment.start)}] ${segment.text}`).join('\n');
  res.type('text/plain; charset=utf-8');
  res.attachment(`${name}-transcript.txt`);
  res.send(body + (body ? '\n' : ''));
}
function formatTimestamp(seconds) {
  const value = Math.max(0, Math.floor(Number(seconds) || 0));
  return `${String(Math.floor(value / 3600)).padStart(2, '0')}:${String(Math.floor(value % 3600 / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;
}
export async function notes(req, res) {
  await owned(Lecture, req.params.id, req.user);
  res.json(await GeneratedNotes.findOne({
    lecture: req.params.id
  }));
}
export async function regenerateNotes(req, res) {
  const lecture = await owned(Lecture, req.params.id, req.user);
  if (!lecture.transcript) throw new ApiError(409, 'Wait for transcription to finish.');
  res.status(202).json(await enqueue(lecture, 'notes'));
}
export async function quiz(req, res) {
  const lecture = await owned(Lecture, req.params.id, req.user);
  res.json(safeQuiz(await Quiz.findById(lecture.quiz)));
}
export async function generateQuiz(req, res) {
  const lecture = await owned(Lecture, req.params.id, req.user);
  if (!lecture.transcript) throw new ApiError(409, 'Wait for transcription to finish.');
  res.status(202).json(await enqueue(lecture, 'quiz', quizOptions.parse(req.body)));
}
export async function flashcards(req, res) {
  await owned(Lecture, req.params.id, req.user);
  res.json(await Flashcard.find({
    lecture: req.params.id,
    user: req.user._id
  }));
}
export async function study(req, res) {
  const lecture = await owned(Lecture, req.params.id, req.user);
  const seconds = z.number().int().min(1).max(60).parse(req.body.seconds);
  lecture.lastOpened = new Date();
  await lecture.save();
  await StudyEvent.create({
    lecture: lecture.id,
    user: req.user.id,
    seconds
  });
  res.json({
    success: true
  });
}
