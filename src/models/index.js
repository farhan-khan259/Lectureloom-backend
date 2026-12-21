import mongoose from 'mongoose';
const {
  Schema
} = mongoose;
const ref = (name, required = true) => ({
  type: Schema.Types.ObjectId,
  ref: name,
  required,
  index: true
});
const make = (name, fields, indexes = []) => {
  const schema = new Schema(fields, {
    timestamps: true
  });
  for (const index of indexes) schema.index(...index);
  return mongoose.model(name, schema);
};
export const User = make('User', {
  fullName: {
    type: String,
    required: true
  },
  email: {
    type: String,
    unique: true,
    required: true,
    lowercase: true
  },
  password: {
    type: String,
    required: true,
    select: false
  },
  role: {
    type: String,
    enum: ['student', 'admin'],
    default: 'student'
  },
  disabled: {
    type: Boolean,
    default: false
  },
  tokenVersion: {
    type: Number,
    default: 0
  },
  onboarding: {
    type: Boolean,
    default: false
  },
  profileImage: String,
  profileImageData: {
    type: Buffer,
    select: false
  },
  profileImageMime: {
    type: String,
    enum: ['image/jpeg', 'image/png', 'image/webp'],
    select: false
  },
  preferences: {
    language: {
      type: String,
      default: 'auto'
    },
    autoScroll: {
      type: Boolean,
      default: true
    },
    speed: {
      type: Number,
      default: 1
    }
  },
  resetHash: {
    type: String,
    select: false
  },
  resetExpires: {
    type: Date,
    select: false
  }
});
export const Course = make('Course', {
  user: ref('User'),
  name: String,
  code: String,
  instructor: String,
  description: String,
  semester: String,
  color: {
    type: String,
    default: '#6554d9'
  }
}, [[{
  user: 1,
  createdAt: -1
}]]);
export const Lecture = make('Lecture', {
  user: ref('User'),
  course: ref('Course'),
  title: String,
  topic: String,
  description: String,
  file: {
    name: String,
    originalName: String,
    mime: String,
    size: Number
  },
  language: String,
  duration: {
    type: Number,
    default: 0
  },
  processingStatus: {
    type: String,
    default: 'queued'
  },
  options: {
    quizSize: {
      type: Number,
      default: 5
    },
    difficulty: {
      type: String,
      default: 'mixed'
    }
  },
  transcript: ref('Transcript', false),
  notes: ref('GeneratedNotes', false),
  quiz: ref('Quiz', false),
  flashcards: [ref('Flashcard', false)],
  topics: [{
    title: String,
    start: Number,
    end: Number
  }],
  lastOpened: Date
}, [[{
  user: 1,
  course: 1,
  createdAt: -1
}]]);
export const Transcript = make('Transcript', {
  user: ref('User'),
  lecture: {
    ...ref('Lecture'),
    unique: true
  },
  text: String,
  segments: [{
    start: Number,
    end: Number,
    text: String
  }],
  language: String,
  metadata: Schema.Types.Mixed
}, [[{
  text: 'text'
}, {
  default_language: 'none',
  language_override: 'searchLanguage'
}]]);
export const GeneratedNotes = make('GeneratedNotes', {
  user: ref('User'),
  lecture: {
    ...ref('Lecture'),
    unique: true
  },
  generationProvider: String,
  summary: String,
  sections: [{
    title: String,
    explanation: String,
    keyPoints: [String],
    sourceTimestamp: Number
  }],
  definitions: [{
    term: String,
    definition: String
  }],
  examples: [String],
  concepts: [String],
  revisionPoints: [String],
  takeaways: [String]
});
export const Quiz = make('Quiz', {
  user: ref('User'),
  lecture: ref('Lecture'),
  difficulty: String,
  questions: [{
    question: String,
    options: [String],
    correctAnswer: Number,
    explanation: String,
    sourceTimestamp: Number
  }]
});
export const QuizAttempt = make('QuizAttempt', {
  user: ref('User'),
  lecture: ref('Lecture'),
  quiz: ref('Quiz'),
  answers: [Number],
  score: Number,
  percentage: Number,
  duration: Number,
  submittedAt: {
    type: Date,
    default: Date.now
  }
}, [[{
  user: 1,
  submittedAt: -1
}]]);
export const Flashcard = make('Flashcard', {
  user: ref('User'),
  lecture: ref('Lecture'),
  front: String,
  back: String,
  sourceTimestamp: Number,
  known: {
    type: Boolean,
    default: false
  },
  reviews: {
    type: Number,
    default: 0
  },
  reviewedAt: Date
});
export const ProcessingJob = make('ProcessingJob', {
  user: ref('User'),
  lecture: {
    ...ref('Lecture'),
    unique: true
  },
  status: {
    type: String,
    default: 'queued'
  },
  stage: {
    type: String,
    default: 'uploaded'
  },
  completedStages: [String],
  error: String,
  leaseUntil: Date,
  leaseToken: String,
  attempts: {
    type: Number,
    default: 0
  },
  kind: {
    type: String,
    default: 'all'
  },
  options: Schema.Types.Mixed
}, [[{
  status: 1,
  leaseUntil: 1,
  createdAt: 1
}]]);
export const StudyEvent = make('StudyEvent', {
  user: ref('User'),
  lecture: ref('Lecture'),
  seconds: Number
}, [[{
  user: 1,
  createdAt: -1
}]]);
