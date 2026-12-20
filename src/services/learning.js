import { Course, Lecture, Transcript, GeneratedNotes, Quiz, QuizAttempt, Flashcard, ProcessingJob, StudyEvent } from '../models/index.js';
import { ApiError, must } from '../utils/errors.js';
import { storage } from './storage.js';
export const owned = async (Model, id, user) => must(await Model.findOne({
  _id: id,
  user: user._id
}));
export async function removeLecture(lecture) {
  await ProcessingJob.updateOne({
    lecture: lecture._id
  }, {
    status: 'cancelled',
    leaseToken: null
  });
  await Promise.all([Transcript, GeneratedNotes, QuizAttempt, Quiz, Flashcard, StudyEvent].map(M => M.deleteMany({
    lecture: lecture._id
  })));
  await lecture.deleteOne();
  await storage.remove(lecture.file?.name);
  await ProcessingJob.deleteOne({
    lecture: lecture._id
  });
}
export async function removeCourse(course) {
  for (const lecture of await Lecture.find({
    course: course._id,
    user: course.user
  })) await removeLecture(lecture);
  await course.deleteOne();
}
export async function enqueue(lecture, kind = 'all', options = {}) {
  let job;
  try {
    job = await ProcessingJob.findOneAndUpdate({
      lecture: lecture._id,
      status: {
        $nin: ['running', 'queued', 'preparing']
      }
    }, {
      user: lecture.user,
      status: 'preparing',
      stage: 'uploaded',
      kind,
      options,
      completedStages: [],
      error: null,
      leaseUntil: new Date(Date.now() + 90000),
      leaseToken: null
    }, {
      upsert: true,
      new: true
    });
  } catch (e) {
    if (e.code === 11000) throw new ApiError(409, 'This lecture is already processing.');
    throw e;
  }
  lecture.processingStatus = 'queued';
  await lecture.save();
  return must(await ProcessingJob.findOneAndUpdate({
    _id: job._id,
    status: 'preparing'
  }, {
    status: 'queued',
    leaseUntil: null
  }, {
    new: true
  }), 409, 'The job was cancelled before it could be queued.');
}
export const safeQuiz = quiz => quiz && {
  _id: quiz._id,
  lecture: quiz.lecture,
  difficulty: quiz.difficulty,
  questions: quiz.questions.map(q => ({
    _id: q._id,
    question: q.question,
    options: q.options
  }))
};
export async function submitQuiz(quiz, user, answers, duration) {
  if (answers.length !== quiz.questions.length || answers.some(a => !Number.isInteger(a) || a < -1 || a > 3)) throw new ApiError(400, 'Answers must match every quiz question.');
  const score = quiz.questions.reduce((n, q, i) => n + Number(q.correctAnswer === answers[i]), 0);
  return QuizAttempt.create({
    user: user._id,
    lecture: quiz.lecture,
    quiz: quiz._id,
    answers,
    score,
    percentage: Math.round(score / quiz.questions.length * 100),
    duration
  });
}
export async function progress(user, courseId) {
  const filter = {
    user: user._id,
    ...(courseId ? {
      course: courseId
    } : {})
  };
  const lectures = await Lecture.find(filter).select('_id title course duration lastOpened processingStatus').lean();
  const scope = {
    user: user._id,
    ...(courseId ? {
      lecture: {
        $in: lectures.map(l => l._id)
      }
    } : {})
  };
  const [courses, attempts, cards, events] = await Promise.all([Course.find({
    user: user._id
  }).lean(), QuizAttempt.find(scope).sort({
    submittedAt: 1
  }).populate('lecture', 'title course').lean(), Flashcard.find(scope).lean(), StudyEvent.find(scope).lean()]);
  const average = a => a.length ? Math.round(a.reduce((s, x) => s + x.percentage, 0) / a.length) : 0;
  const activity = Array.from({
    length: 7
  }, (_, i) => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - 6 + i);
    const date = d.toISOString().slice(0, 10);
    return {
      date,
      minutes: Math.round(events.filter(e => e.createdAt.toISOString().startsWith(date)).reduce((n, e) => n + e.seconds, 0) / 60),
      quizzes: attempts.filter(a => a.submittedAt.toISOString().startsWith(date)).length
    };
  });
  return {
    totalCourses: courseId ? 1 : courses.length,
    totalLectures: lectures.length,
    hoursProcessed: +(lectures.reduce((n, l) => n + l.duration, 0) / 3600).toFixed(1),
    quizzesCompleted: attempts.length,
    averageScore: average(attempts),
    bestScore: Math.max(0, ...attempts.map(a => a.percentage)),
    flashcardsStudied: cards.filter(c => c.reviews > 0).length,
    totalStudyTime: events.reduce((n, e) => n + e.seconds, 0),
    lecturesReviewed: lectures.filter(l => l.lastOpened).length,
    activity,
    attempts: attempts.slice(-30).reverse(),
    performance: attempts.slice(-20).map(a => ({
      date: a.submittedAt.toISOString().slice(0, 10),
      score: a.percentage
    })),
    coursePerformance: courses.map(c => ({
      name: c.name,
      score: average(attempts.filter(a => String(a.lecture?.course) === String(c._id)))
    })),
    weakTopics: attempts.filter(a => a.percentage < 60).slice(-5).reverse().map(a => ({
      lecture: a.lecture?._id,
      title: a.lecture?.title || 'Deleted lecture',
      score: a.percentage
    }))
  };
}
export async function search(user, query) {
  const regex = new RegExp(query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  const scope = {
    user: user._id
  };
  const [courses, lectures, transcripts, notes] = await Promise.all([Course.find({
    ...scope,
    $or: [{
      name: regex
    }, {
      code: regex
    }]
  }).limit(15).lean(), Lecture.find({
    ...scope,
    $or: [{
      title: regex
    }, {
      topic: regex
    }, {
      'topics.title': regex
    }]
  }).populate('course', 'name').limit(20).lean(), Transcript.find({
    ...scope,
    text: regex
  }).populate('lecture', 'title course').limit(20).lean(), GeneratedNotes.find({
    ...scope,
    $or: [{
      summary: regex
    }, {
      'sections.explanation': regex
    }, {
      'sections.title': regex
    }]
  }).populate('lecture', 'title course').limit(20).lean()]);
  return [...courses.map(c => ({
    type: 'Course',
    title: c.name,
    text: c.code,
    url: `/courses/${c._id}`
  })), ...lectures.map(l => ({
    type: 'Lecture',
    title: l.title,
    text: `${l.course?.name || ''} · ${l.topic || ''}`,
    url: `/lectures/${l._id}`
  })), ...transcripts.flatMap(t => t.segments.filter(s => regex.test(s.text)).slice(0, 5).map(s => ({
    type: 'Transcript',
    title: t.lecture?.title,
    text: s.text,
    timestamp: s.start,
    url: `/lectures/${t.lecture?._id}?t=${s.start}`
  }))), ...notes.map(n => ({
    type: 'Notes',
    title: n.lecture?.title,
    text: n.summary,
    url: `/lectures/${n.lecture?._id}?tab=notes`
  }))];
}
