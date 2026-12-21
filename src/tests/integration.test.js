import { beforeAll, afterAll, describe, it, expect } from 'vitest';
import request from 'supertest';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import crypto from 'node:crypto';
import path from 'node:path';
import http from 'node:http';
process.env.JWT_SECRET = crypto.randomBytes(48).toString('hex');
process.env.AI_SERVICE_KEY = crypto.randomBytes(24).toString('hex');
process.env.MONGOMS_DOWNLOAD_DIR = path.resolve('../../../work/mongodb-binaries');
process.env.MONGOMS_VERSION = '7.0.14';
process.env.UPLOAD_DIR = path.resolve('../../../work/test-uploads');
let app, db, models, alice, bob, course, lecture, quiz, attempt;
beforeAll(async () => {
  db = await MongoMemoryServer.create();
  await mongoose.connect(db.getUri());
  ({
    app
  } = await import('../app.js'));
  models = await import('../models/index.js');
  await Promise.all(Object.values(models).map(M => M.init()));
  alice = request.agent(app);
  bob = request.agent(app);
});
afterAll(async () => {
  await mongoose.disconnect();
  await db?.stop();
});
describe.sequential('Persistent student workflow and authorization', () => {
  it('registers with a hashed password and secure session', async () => {
    const r = await alice.post('/api/auth/register').send({
      fullName: 'Alice Student',
      email: 'alice@example.test',
      password: 'safe-password-2026'
    });
    expect(r.status).toBe(201);
    expect(r.body.password).toBeUndefined();
    expect(r.headers['set-cookie'][0]).toContain('HttpOnly');
    const saved = await models.User.findOne({
      email: 'alice@example.test'
    }).select('+password');
    expect(saved.password).not.toBe('safe-password-2026');
    expect((await alice.get('/api/auth/me')).body.fullName).toBe('Alice Student');
    await bob.post('/api/auth/register').send({
      fullName: 'Bob Student',
      email: 'bob@example.test',
      password: 'safe-password-2026'
    });
  });
  it('rejects invalid login, injection and untrusted origins', async () => {
    expect((await request(app).post('/api/auth/login').send({
      email: 'alice@example.test',
      password: 'wrong'
    })).status).toBe(401);
    expect((await request(app).post('/api/auth/login').send({
      email: {
        $ne: ''
      },
      password: 'wrong'
    })).status).toBe(400);
    expect((await alice.post('/api/courses').set('Origin', 'https://evil.test').send({
      name: 'Bad'
    })).status).toBe(403);
  });
  it('stores profile pictures per account and serves them only to that account', async () => {
    const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/a9sAAAAASUVORK5CYII=', 'base64');
    const invalid = await alice.post('/api/auth/me/profile-image').attach('profileImage', Buffer.from('<svg></svg>'), {
      filename: 'avatar.png',
      contentType: 'image/png'
    });
    expect(invalid.status).toBe(400);
    const uploaded = await alice.post('/api/auth/me/profile-image').attach('profileImage', image, {
      filename: 'avatar.png',
      contentType: 'image/png'
    });
    expect(uploaded.status).toBe(200);
    expect(uploaded.body.profileImage).toBe('/api/auth/me/profile-image');
    expect(uploaded.body.profileImageData).toBeUndefined();
    const stored = await models.User.findOne({
      email: 'alice@example.test'
    }).select('+profileImageData +profileImageMime');
    expect(Buffer.from(stored.profileImageData).equals(image)).toBe(true);
    expect(stored.profileImageMime).toBe('image/png');
    const fetched = await alice.get('/api/auth/me/profile-image');
    expect(fetched.status).toBe(200);
    expect(fetched.headers['content-type']).toMatch(/^image\/png/);
    expect((await bob.get('/api/auth/me/profile-image')).status).toBe(404);
    const removed = await alice.delete('/api/auth/me/profile-image');
    expect(removed.status).toBe(200);
    expect(removed.body.profileImage).toBe('');
    expect((await alice.get('/api/auth/me/profile-image')).status).toBe(404);
  });
  it('explains when password-reset email is not configured', async () => {
    const smtpHost = process.env.SMTP_HOST;
    process.env.SMTP_HOST = '';
    try {
      const response = await request(app).post('/api/auth/forgot-password').send({
        email: 'nobody@example.test'
      });
      expect(response.status).toBe(503);
      expect(response.body.message).toBe('Password reset email is not configured. Contact your administrator.');
    } finally {
      if (smtpHost === undefined) delete process.env.SMTP_HOST;else process.env.SMTP_HOST = smtpHost;
    }
  });
  it('renders password-reset email for HTML and plain-text clients safely', async () => {
    const {
      createPasswordResetEmail
    } = await import('../services/auth.js');
    const resetUrl = 'https://lectureloom.test/reset-password?token=abc&source=email';
    const message = createPasswordResetEmail('Farhan <img src=x onerror=alert(1)>', resetUrl);
    expect(message.subject).toBe('Reset your Lectureloom password');
    expect(message.text).toContain(resetUrl);
    expect(message.text).toContain('within one hour');
    expect(message.html).toContain('Reset my password');
    expect(message.html).toContain('href="https://lectureloom.test/reset-password?token=abc&amp;source=email"');
    expect(message.html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(message.html).not.toContain('<img src=x');
  });
  it('creates, reads and edits a course without exposing it to another user', async () => {
    const r = await alice.post('/api/courses').send({
      name: 'Operating Systems',
      code: 'CS301'
    });
    expect(r.status).toBe(201);
    course = r.body;
    expect((await alice.get('/api/courses')).body).toHaveLength(1);
    expect((await bob.get(`/api/courses/${course._id}`)).status).toBe(404);
    expect((await alice.put(`/api/courses/${course._id}`).send({
      name: 'Operating Systems II',
      code: 'CS302'
    })).body.name).toBe('Operating Systems II');
  });
  it('rejects disguised media files', async () => {
    const r = await alice.post('/api/lectures').field('title', 'Fake lecture').field('course', course._id).attach('media', Buffer.from('<script>bad</script>'), {
      filename: 'fake.mp4',
      contentType: 'video/mp4'
    });
    expect(r.status).toBe(400);
  });
  it('uploads real WAV bytes, stores a job, and serves protected media ranges', async () => {
    const wav = Buffer.alloc(32044);
    wav.write('RIFF', 0);
    wav.writeUInt32LE(32036, 4);
    wav.write('WAVEfmt ', 8);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(16000, 24);
    wav.writeUInt32LE(32000, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write('data', 36);
    wav.writeUInt32LE(32000, 40);
    const r = await alice.post('/api/lectures').field('title', 'Process Management').field('course', course._id).attach('media', wav, {
      filename: 'lecture.wav',
      contentType: 'audio/wav'
    });
    expect(r.status).toBe(201);
    lecture = r.body;
    expect((await alice.get(`/api/lectures/${lecture._id}/status`)).body.status).toBe('queued');
    expect((await bob.get(`/api/lectures/${lecture._id}/media`)).status).toBe(404);
    expect((await alice.get(`/api/lectures/${lecture._id}/media`).set('Range', 'bytes=0-43')).status).toBe(206);
  });
  it('stores transcripts whose detected language is unsupported by Mongo text stemming', async () => {
    const user = await models.User.findOne({
      email: 'alice@example.test'
    });
    const transcript = await models.Transcript.create({
      user: user.id,
      lecture: lecture._id,
      language: 'hi',
      text: 'Example transcript with a detected Hindi language.',
      segments: [{
        start: 0,
        end: 1,
        text: 'Example transcript with a detected Hindi language.'
      }]
    });
    expect(transcript.language).toBe('hi');
  });
  it('downloads a timestamped transcript only for its owner', async () => {
    const downloaded = await alice.get(`/api/lectures/${lecture._id}/transcript/download`);
    expect(downloaded.status).toBe(200);
    expect(downloaded.headers['content-disposition']).toMatch(/attachment; filename=.*transcript\.txt/);
    expect(downloaded.text).toContain('[00:00:00] Example transcript');
    expect((await bob.get(`/api/lectures/${lecture._id}/transcript/download`)).status).toBe(404);
  });
  it('cancels and retries durable jobs', async () => {
    expect((await alice.post(`/api/lectures/${lecture._id}/cancel`)).body.status).toBe('cancelled');
    expect((await alice.post(`/api/lectures/${lecture._id}/retry`)).status).toBe(202);
    expect((await alice.post(`/api/lectures/${lecture._id}/retry`)).status).toBe(409);
  });
  it('scores on the server, hides answer keys, and persists attempts', async () => {
    const user = await models.User.findOne({
      email: 'alice@example.test'
    });
    quiz = await models.Quiz.create({
      user: user.id,
      lecture: lecture._id,
      difficulty: 'easy',
      questions: [{
        question: 'What does a scheduler select?',
        options: ['A process', 'A display', 'A keyboard', 'A font'],
        correctAnswer: 0,
        explanation: 'The scheduler selects a process to execute.',
        sourceTimestamp: 0
      }]
    });
    await models.Lecture.updateOne({
      _id: lecture._id
    }, {
      quiz: quiz.id
    });
    const publicQuiz = (await alice.get(`/api/quizzes/${quiz.id}`)).body;
    expect(publicQuiz.questions[0].correctAnswer).toBeUndefined();
    expect(publicQuiz.questions[0].explanation).toBeUndefined();
    const r = await alice.post(`/api/quizzes/${quiz.id}/submit`).send({
      answers: [0],
      duration: 15,
      score: 0
    });
    expect(r.status).toBe(201);
    expect(r.body.percentage).toBe(100);
    attempt = r.body;
    expect((await alice.get(`/api/attempts/${attempt._id}`)).body.quiz.questions[0].correctAnswer).toBe(0);
    expect((await bob.get(`/api/attempts/${attempt._id}`)).status).toBe(404);
    expect((await alice.post(`/api/quizzes/${quiz.id}/submit`).send({
      answers: [5],
      duration: 15
    })).status).toBe(400);
  });
  it('stores flashcard reviews and aggregates real study data', async () => {
    const user = await models.User.findOne({
      email: 'alice@example.test'
    });
    const card = await models.Flashcard.create({
      user: user.id,
      lecture: lecture._id,
      front: 'What is a process?',
      back: 'A program in execution.',
      sourceTimestamp: 0
    });
    expect((await alice.post(`/api/flashcards/${card.id}/review`).send({
      known: true
    })).body.reviews).toBe(1);
    expect((await alice.post(`/api/lectures/${lecture._id}/study`).send({
      seconds: 30
    })).status).toBe(200);
    const p = (await alice.get('/api/progress')).body;
    expect(p.totalCourses).toBe(1);
    expect(p.quizzesCompleted).toBe(1);
    expect(p.averageScore).toBe(100);
    expect(p.flashcardsStudied).toBe(1);
    expect(p.totalStudyTime).toBe(30);
    expect((await bob.get('/api/progress')).body.totalLectures).toBe(0);
  });
  it('searches owned content and denies student admin access', async () => {
    expect((await alice.get('/api/search?q=Process')).body).toHaveLength(1);
    expect((await bob.get('/api/search?q=Process')).body).toHaveLength(0);
    expect((await alice.get('/api/admin')).status).toBe(403);
  });
  it('runs every worker stage against a labeled AI contract test double', async () => {
    const {
      config
    } = await import('../config.js');
    const original = config.ai;
    const calls = [];
    const server = http.createServer(async (req, res) => {
      for await (const chunk of req) {}
      calls.push(req.url);
      const question = {
        question: 'What is a process?',
        options: ['Running program', 'A font', 'A cable', 'A screen'],
        correctAnswer: 0,
        explanation: 'The lecture defines a process as a running program.',
        sourceTimestamp: 0
      };
      const values = {
        '/prepare': {
          duration: 1
        },
        '/transcribe': {
          text: 'A process is a program in execution.',
          segments: [{
            start: 0,
            end: 1,
            text: 'A process is a program in execution.'
          }],
          language: 'en',
          duration: 1
        },
        '/summarize': {
          summary: 'Processes are running programs.',
          sections: [{
            title: 'Processes',
            explanation: 'Programs in execution.',
            keyPoints: ['A process runs a program.'],
            sourceTimestamp: 0
          }],
          definitions: [],
          examples: [],
          concepts: ['Processes'],
          revisionPoints: [],
          takeaways: ['A process is a running program.']
        },
        '/extract-topics': {
          topics: [{
            title: 'Processes',
            start: 0,
            end: 1
          }]
        },
        '/generate-quiz': {
          questions: [question]
        },
        '/generate-flashcards': {
          flashcards: [{
            front: 'Define a process',
            back: 'A program in execution.',
            sourceTimestamp: 0
          }]
        }
      };
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(values[req.url]));
    });
    await new Promise(r => server.listen(0, '127.0.0.1', r));
    config.ai = `http://127.0.0.1:${server.address().port}`;
    try {
      const job = await models.ProcessingJob.findOneAndUpdate({
        lecture: lecture._id
      }, {
        status: 'running',
        leaseToken: 'test-lease',
        leaseUntil: new Date(Date.now() + 90000)
      }, {
        new: true
      });
      const {
        runJob
      } = await import('../jobs/worker.js');
      await runJob(job);
      expect(calls).toEqual(['/prepare', '/transcribe', '/summarize', '/extract-topics', '/generate-quiz', '/generate-flashcards']);
      expect((await models.ProcessingJob.findById(job.id)).status).toBe('completed');
      expect((await models.Lecture.findById(lecture._id)).processingStatus).toBe('completed');
      expect((await alice.get(`/api/lectures/${lecture._id}/transcript`)).body.segments[0].start).toBe(0);
      expect((await alice.get(`/api/lectures/${lecture._id}/notes`)).body.summary).toContain('Processes');
    } finally {
      config.ai = original;
      await new Promise(r => server.close(r));
    }
  });
  it('allows an admin to disable another user and blocks their existing session', async () => {
    await models.User.updateOne({
      email: 'alice@example.test'
    }, {
      role: 'admin'
    });
    expect((await alice.get('/api/admin')).status).toBe(200);
    const adminSession = request.agent(app);
    expect((await adminSession.post('/api/auth/admin-login').send({
      email: 'alice@example.test',
      password: 'safe-password-2026'
    })).status).toBe(200);
    expect((await adminSession.get('/api/admin')).status).toBe(200);
    expect((await adminSession.get('/api/courses')).status).toBe(403);
    expect((await request(app).post('/api/auth/admin-login').send({
      email: 'bob@example.test',
      password: 'safe-password-2026'
    })).status).toBe(403);
    expect((await request(app).post('/api/auth/login').send({
      email: 'alice@example.test',
      password: 'safe-password-2026'
    })).status).toBe(403);
    const bobUser = await models.User.findOne({
      email: 'bob@example.test'
    });
    expect((await alice.patch(`/api/admin/users/${bobUser.id}`).send({
      disabled: true
    })).status).toBe(200);
    expect((await bob.get('/api/auth/me')).status).toBe(401);
    await models.User.updateOne({
      email: 'alice@example.test'
    }, {
      role: 'student'
    });
  });
  it('deletes course dependencies and revokes the session on logout', async () => {
    expect((await alice.delete(`/api/courses/${course._id}`)).status).toBe(200);
    expect(await models.Lecture.countDocuments()).toBe(0);
    expect(await models.QuizAttempt.countDocuments()).toBe(0);
    expect((await alice.post('/api/auth/logout')).status).toBe(200);
    expect((await alice.get('/api/auth/me')).status).toBe(401);
  });
});
