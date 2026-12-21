import mongoose from 'mongoose';
import { config } from './config.js';
import { Transcript } from './models/index.js';

const indexOptions = {
  name: 'text_text',
  default_language: 'none',
  language_override: 'searchLanguage'
};

await mongoose.connect(config.mongo, {
  autoIndex: false,
  serverSelectionTimeoutMS: 10000
});

try {
  let indexes;
  try {
    indexes = await Transcript.collection.indexes();
  } catch (error) {
    if (error.code !== 26 && error.codeName !== 'NamespaceNotFound') throw error;
    indexes = [];
  }

  const textIndex = indexes.find(index => index.key?._fts === 'text');
  const matches = textIndex?.default_language === indexOptions.default_language
    && textIndex?.language_override === indexOptions.language_override;

  if (textIndex && !matches) await Transcript.collection.dropIndex(textIndex.name);
  if (!matches) await Transcript.collection.createIndex({ text: 'text' }, indexOptions);

  console.log('Transcript text index supports detected non-English languages.');
} finally {
  await mongoose.disconnect();
}
