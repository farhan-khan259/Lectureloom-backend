import mongoose from 'mongoose';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { config, validateConfig } from '../config.js';
import { Lecture, Transcript, GeneratedNotes, Quiz, QuizAttempt, Flashcard, ProcessingJob } from '../models/index.js';
import { aiRequest } from '../services/ai.js';
export async function runJob(job) {
  const token = job.leaseToken;
  const controller = new AbortController();
  const active = async () => {
    if (!(await ProcessingJob.exists({
      _id: job._id,
      status: 'running',
      leaseToken: token
    }))) {
      controller.abort();
      throw new Error('Job cancelled or lease lost.');
    }
  };
  const heartbeat = setInterval(async () => {
    try {
      const result = await ProcessingJob.updateOne({
        _id: job._id,
        status: 'running',
        leaseToken: token
      }, {
        leaseUntil: new Date(Date.now() + 90000)
      });
      if (!result.modifiedCount) controller.abort();
    } catch {
      controller.abort();
    }
  }, 20000);
  const stage = async (name, work) => {
    await active();
    await ProcessingJob.updateOne({
      _id: job._id,
      leaseToken: token
    }, {
      stage: name
    });
    const result = await work();
    await active();
    await ProcessingJob.updateOne({
      _id: job._id,
      leaseToken: token
    }, {
      $addToSet: {
        completedStages: name
      }
    });
    return result;
  };
  try {
    const lecture = await Lecture.findById(job.lecture);
    if (!lecture) throw new Error('Lecture was deleted.');
    await Lecture.updateOne({
      _id: lecture._id
    }, {
      processingStatus: 'running'
    });
    let transcript = await Transcript.findOne({
      lecture: lecture._id
    });
    if (job.kind === 'all') {
      await stage('extracting_audio', () => aiRequest('prepare', {
        filename: lecture.file.name
      }, controller.signal));
      const data = await stage('transcribing', () => aiRequest('transcribe', {
        filename: lecture.file.name,
        language: lecture.language
      }, controller.signal));
      transcript = await Transcript.findOneAndUpdate({
        lecture: lecture._id
      }, {
        ...data,
        user: lecture.user
      }, {
        upsert: true,
        new: true
      });
      await Lecture.updateOne({
        _id: lecture._id
      }, {
        transcript: transcript._id,
        duration: data.duration,
        language: data.language
      });
    }
    if (!transcript) throw new Error('A transcript is required before generating study material.');
    const input = {
      segments: transcript.segments.map(s => ({
        start: s.start,
        end: s.end,
        text: s.text
      }))
    };
    if (['all', 'notes'].includes(job.kind)) {
      const notes = await stage('generating_summary', () => aiRequest('summarize', input, controller.signal));
      const saved = await GeneratedNotes.findOneAndUpdate({
        lecture: lecture._id
      }, {
        ...notes,
        user: lecture.user
      }, {
        upsert: true,
        new: true
      });
      await Lecture.updateOne({
        _id: lecture._id
      }, {
        notes: saved._id
      });
    }
    if (job.kind === 'all') {
      const {
        topics
      } = await stage('extracting_topics', () => aiRequest('extract-topics', input, controller.signal));
      await Lecture.updateOne({
        _id: lecture._id
      }, {
        topics
      });
    }
    if (['all', 'quiz'].includes(job.kind)) {
      const options = job.kind === 'quiz' ? job.options : lecture.options;
      const data = await stage('generating_quiz', () => aiRequest('generate-quiz', {
        ...input,
        count: options.quizSize,
        difficulty: options.difficulty
      }, controller.signal));
      const quiz = await Quiz.create({
        ...data,
        user: lecture.user,
        lecture: lecture._id,
        difficulty: data.difficulty || options.difficulty
      });
      await Lecture.updateOne({
        _id: lecture._id
      }, {
        quiz: quiz._id
      });
      const previousQuiz = lecture.quiz;
      // Preserve a quiz that backs a recorded attempt; otherwise remove the
      // superseded answer key instead of allowing unbounded accumulation.
      if (previousQuiz && String(previousQuiz) !== String(quiz._id) && !(await QuizAttempt.exists({ quiz: previousQuiz }))) {
        await Quiz.deleteOne({
          _id: previousQuiz
        });
      }
    }
    if (job.kind === 'all') {
      const {
        flashcards
      } = await stage('generating_flashcards', () => aiRequest('generate-flashcards', input, controller.signal));
      await Flashcard.deleteMany({
        lecture: lecture._id
      });
      const saved = await Flashcard.insertMany(flashcards.map(f => ({
        ...f,
        user: lecture.user,
        lecture: lecture._id
      })));
      await Lecture.updateOne({
        _id: lecture._id
      }, {
        flashcards: saved.map(f => f._id)
      });
    }
    await stage('finalizing', async () => {});
    await active();
    await ProcessingJob.updateOne({
      _id: job._id,
      leaseToken: token,
      status: 'running'
    }, {
      status: 'completed',
      stage: 'completed',
      leaseUntil: null
    });
    await Lecture.updateOne({
      _id: job.lecture,
      processingStatus: 'running'
    }, {
      processingStatus: 'completed'
    });
  } catch (e) {
    const result = await ProcessingJob.updateOne({
      _id: job._id,
      status: 'running',
      leaseToken: token
    }, {
      status: 'failed',
      error: e.message.slice(0, 1000),
      leaseUntil: null
    });
    if (result.modifiedCount) await Lecture.updateOne({
      _id: job.lecture
    }, {
      processingStatus: 'failed'
    });
  } finally {
    clearInterval(heartbeat);
  }
}
export async function worker() {
  validateConfig();
  await mongoose.connect(config.mongo);
  let stopping = false;
  process.on('SIGTERM', () => {
    stopping = true;
  });
  process.on('SIGINT', () => {
    stopping = true;
  });
  console.log('Lecture processing worker ready.');
  while (!stopping) {
    const job = await ProcessingJob.findOneAndUpdate({
      $or: [{
        status: 'queued'
      }, {
        status: {
          $in: ['running', 'preparing']
        },
        leaseUntil: {
          $lt: new Date()
        }
      }]
    }, {
      status: 'running',
      leaseUntil: new Date(Date.now() + 90000),
      leaseToken: crypto.randomUUID(),
      $inc: {
        attempts: 1
      }
    }, {
      sort: {
        createdAt: 1
      },
      new: true
    });
    if (job) await runJob(job);else await new Promise(r => setTimeout(r, 1500));
  }
  await mongoose.disconnect();
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) worker().catch(e => {
  console.error(e.message);
  process.exitCode = 1;
});
