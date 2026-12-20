import 'dotenv/config';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { User } from './models/index.js';
import { config } from './config.js';
const mode = process.argv[2];
if (mode === '--bootstrap') {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !email.includes('@') || !password || password.length < 20 || password.length > 72) {
    throw new Error('Set ADMIN_EMAIL and an ADMIN_PASSWORD of 20 to 72 characters in backend/.env.');
  }
  await mongoose.connect(config.mongo);
  try {
    const existing = await User.findOne({
      email
    }).select('+password');
    if (existing) {
      if (existing.role !== 'admin' || !(await bcrypt.compare(password, existing.password))) {
        throw new Error('That email already belongs to another account. Choose a new ADMIN_EMAIL; no account was changed.');
      }
      console.log('The configured administrator account already exists; no changes made.');
    } else {
      await User.create({
        fullName: 'Lectureloom Administrator',
        email,
        password: await bcrypt.hash(password, 12),
        role: 'admin',
        onboarding: true
      });
      console.log('The configured administrator account was created.');
    }
  } finally {
    await mongoose.disconnect();
  }
} else {
  const email = mode;
  if (!email || !email.includes('@')) throw new Error('Usage: node src/create-admin.js existing-account@example.com or npm run create-admin');
  await mongoose.connect(config.mongo);
  try {
    const user = await User.findOneAndUpdate({
      email: email.toLowerCase()
    }, {
      role: 'admin'
    }, {
      new: true
    });
    if (!user) throw new Error('Register the account first.');
    console.log('The specified existing account is now an administrator.');
  } finally {
    await mongoose.disconnect();
  }
}
