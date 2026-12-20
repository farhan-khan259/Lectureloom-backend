import 'dotenv/config';
import mongoose from 'mongoose';
import { User } from './models/index.js';
import { config } from './config.js';
const email = process.argv[2];
if (!email || !email.includes('@')) throw new Error('Usage: node src/create-admin.js existing-account@example.com');
await mongoose.connect(config.mongo);
const user = await User.findOneAndUpdate({
  email: email.toLowerCase()
}, {
  role: 'admin'
}, {
  new: true
});
if (!user) throw new Error('Register the account first.');
console.log('The specified existing account is now an administrator.');
await mongoose.disconnect();
