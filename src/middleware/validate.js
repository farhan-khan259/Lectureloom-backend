import { z } from 'zod';
export const id = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid record ID.');
export const courseSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z.string().trim().max(30).default(''),
  instructor: z.string().trim().max(120).default(''),
  description: z.string().max(3000).default(''),
  semester: z.string().max(60).default(''),
  color: z.string().regex(/^#[a-f\d]{6}$/i).default('#6554d9')
});
export const quizOptions = z.object({
  quizSize: z.coerce.number().refine(x => [5, 10, 15, 20].includes(x)).default(5),
  difficulty: z.enum(['easy', 'medium', 'hard', 'mixed']).default('mixed')
});
export const lectureSchema = z.object({
  title: z.string().trim().min(2).max(180),
  course: id,
  topic: z.string().max(180).default(''),
  description: z.string().max(3000).default(''),
  language: z.string().regex(/^(auto|[a-z]{2,3})$/).default('auto'),
  ...quizOptions.shape
});
export const validate = schema => (req, res, next) => {
  try {
    req.body = schema.parse(req.body);
    next();
  } catch (e) {
    next(e);
  }
};
