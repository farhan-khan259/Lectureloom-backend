import 'dotenv/config';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { User, Course } from './models/index.js';
import { config } from './config.js';
if (process.env.NODE_ENV === 'production') throw new Error('Development seed is disabled in production.');
if (!process.env.SEED_EMAIL || !process.env.SEED_PASSWORD || process.env.SEED_PASSWORD.length < 10) throw new Error('Set SEED_EMAIL and SEED_PASSWORD (at least 10 characters). No default credentials are shipped.');
await mongoose.connect(config.mongo);
let user = await User.findOne({
  email: process.env.SEED_EMAIL.toLowerCase()
});
if (!user) user = await User.create({
  fullName: 'Demo Student',
  email: process.env.SEED_EMAIL.toLowerCase(),
  password: await bcrypt.hash(process.env.SEED_PASSWORD, 12),
  onboarding: true
});
for (const [name, code, color] of [['Operating Systems', 'CS-301', '#6554d9'], ['Database Systems', 'CS-302', '#358d8a'], ['Software Engineering', 'SE-301', '#b67a49']]) await Course.updateOne({
  user: user.id,
  code
}, {
  $setOnInsert: {
    user: user.id,
    name,
    code,
    color,
    semester: 'Fall 2026',
    description: 'Development demonstration course. Upload a recording to generate real study material.'
  }
}, {
  upsert: true
});
console.log('Development account and courses are ready. No fabricated analytics or AI outputs were added.');
await mongoose.disconnect();
