import { Course, Lecture } from '../models/index.js';
import { owned, removeCourse } from '../services/learning.js';
export async function list(req, res) {
  const courses = await Course.find({
    user: req.user._id
  }).sort({
    updatedAt: -1
  }).lean();
  const counts = await Lecture.aggregate([{
    $match: {
      user: req.user._id
    }
  }, {
    $group: {
      _id: '$course',
      count: {
        $sum: 1
      }
    }
  }]);
  res.json(courses.map(c => ({
    ...c,
    lectureCount: counts.find(x => String(x._id) === String(c._id))?.count || 0
  })));
}
export async function create(req, res) {
  res.status(201).json(await Course.create({
    ...req.body,
    user: req.user._id
  }));
}
export async function get(req, res) {
  res.json(await owned(Course, req.params.id, req.user));
}
export async function update(req, res) {
  const course = await owned(Course, req.params.id, req.user);
  Object.assign(course, req.body);
  res.json(await course.save());
}
export async function remove(req, res) {
  await removeCourse(await owned(Course, req.params.id, req.user));
  res.json({
    success: true
  });
}
