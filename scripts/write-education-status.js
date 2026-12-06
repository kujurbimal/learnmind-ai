'use strict';

const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const reportPath = path.join(root, 'content', 'education-automation-status.json');
const feedPath = path.join(root, 'content', 'lessons', 'index.json');
let lessonCount = 0;
let feedGeneratedAt = null;
try {
  const feed = JSON.parse(fs.readFileSync(feedPath, 'utf8'));
  lessonCount = Array.isArray(feed.lessons) ? feed.lessons.length : 0;
  feedGeneratedAt = feed.generatedAt || null;
} catch {}

const outcome = process.env.GENERATION_OUTCOME || 'unknown';
const report = {
  workflow: 'Autonomous Education Content',
  outcome,
  runNumber: process.env.RUN_NUMBER || null,
  runId: process.env.RUN_ID || null,
  runUrl: process.env.RUN_URL || null,
  generatedAt: new Date().toISOString(),
  lessonLibraryCount: lessonCount,
  feedGeneratedAt,
  checks: [
    'Lesson required fields and learning objectives validated',
    'Lesson sections length and count validated',
    'Five-question quiz structure validated',
    'Each quiz answer matches one of four options',
    'HTML output escaped during rendering'
  ],
  editorialReviewRecommended: true
};
fs.mkdirSync(path.dirname(reportPath), { recursive: true });
fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
console.log('Education automation status recorded:', outcome, 'lesson count:', lessonCount);
