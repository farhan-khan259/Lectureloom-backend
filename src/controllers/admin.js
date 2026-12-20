import mongoose from 'mongoose';
import { z } from 'zod';
import { User, Course, Lecture, ProcessingJob } from '../models/index.js';
import { config } from '../config.js';
import { enqueue, removeLecture } from '../services/learning.js';
import { must, ApiError } from '../utils/errors.js';
export async function overview(req, res) {
  const [users, courses, lectures, jobs, totalMedia, recentUsers] = await Promise.all([User.countDocuments(), Course.countDocuments(), Lecture.countDocuments(), ProcessingJob.find().sort({
    updatedAt: -1
  }).limit(100).populate('lecture', 'title'), Lecture.aggregate([{
    $group: {
      _id: null,
      bytes: {
        $sum: '$file.size'
      }
    }
  }]), User.find().sort({
    createdAt: -1
  }).limit(100)]);
  let ai;
  try {
    ai = await (await fetch(`${config.ai}/health`, {
      signal: AbortSignal.timeout(3000)
    })).json();
  } catch {
    ai = {
      status: 'unavailable'
    };
  }
  res.json({
    users,
    courses,
    lectures,
    jobs,
    totalMedia: totalMedia[0]?.bytes || 0,
    recentUsers,
    health: {
      database: mongoose.connection.readyState === 1 ? 'connected' : 'unavailable',
      ai
    }
  });
}
export async function disable(req, res) {
  const user = must(await User.findById(req.params.id));
  if (user.id === req.user.id) throw new ApiError(400, 'You cannot disable your own account.');
  user.disabled = z.boolean().parse(req.body.disabled);
  user.tokenVersion++;
  await user.save();
  res.json(user);
}
export async function retry(req, res) {
  const job = must(await ProcessingJob.findById(req.params.id));
  const lecture = must(await Lecture.findById(job.lecture));
  res.status(202).json(await enqueue(lecture, job.kind, job.options));
}
export async function remove(req, res) {
  await removeLecture(must(await Lecture.findById(req.params.id)));
  res.json({
    success: true
  });
}
