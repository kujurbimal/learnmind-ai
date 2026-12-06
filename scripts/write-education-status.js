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
let quality = null;
try {
  const qualityPath = path.join(root, 'content', 'lessons', 'quality-report.json');
  const candidate = JSON.parse(fs.readFileSync(qualityPath, 'utf8'));
  const reportTime = Date.parse(candidate.generatedAt || candidate.reviewedAt || '');
  // The batch report uses generatedAt; per-lesson reports use reviewedAt.
  // Only include a report from this run; ignore stale reports left by earlier runs.
  if (Number.isFinite(reportTime) && Date.now() - reportTime <= 20 * 60 * 1000) quality = candidate;
} catch {}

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
    'HTML output escaped during rendering',
    ...(quality ? [
      'AI rubric quality review: ' + (quality.result || 'batch report').toUpperCase(),
      ...(Number.isFinite(quality.averageScore) ? ['AI quality score: ' + quality.averageScore + '/5'] : []),
      ...(Number.isFinite(quality.publishedCount) ? ['Lessons published this run: ' + quality.publishedCount] : []),
      ...(Number.isFinite(quality.failedCount) ? ['Lessons failed or withheld: ' + quality.failedCount] : []),
      ...(Array.isArray(quality.failures) ? ['Failure details recorded: ' + quality.failures.length] : []),
      ...(Array.isArray(quality.criticalIssues) ? ['Critical issues flagged: ' + quality.criticalIssues.length] : []),
      'Quality gate: average >= 4.0, each category >= 3, zero critical issues'
    ] : ['AI rubric quality report not available for this run'])
  ],
  qualityResult: quality?.result || (quality ? 'batch-report-available' : null),
  batchPublishedCount: Number.isFinite(quality?.publishedCount) ? quality.publishedCount : null,
  batchFailedCount: Number.isFinite(quality?.failedCount) ? quality.failedCount : null,
  batchFailures: Array.isArray(quality?.failures) ? quality.failures : [],
  qualityScore: quality?.averageScore ?? null,
  qualityRubric: quality?.scores || null,
  qualityCriticalIssues: quality?.criticalIssues || [],
  editorialReviewRecommended: true
};
fs.mkdirSync(path.dirname(reportPath), { recursive: true });
fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n', 'utf8');
console.log('Education automation status recorded:', outcome, 'lesson count:', lessonCount);
