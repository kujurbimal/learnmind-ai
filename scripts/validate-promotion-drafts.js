'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const file = path.join(root, 'content', 'promotion', 'promotion-drafts.json');
const reportPath = path.join(root, 'content', 'promotion', 'promotion-quality-report.md');
const errors = [], warnings = [];
if (!fs.existsSync(file)) { console.error('Promotion draft JSON missing; run generator first.'); process.exit(1); }
let report;
try { report = JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { console.error('Draft JSON is invalid:', e.message); process.exit(1); }
if (!Array.isArray(report.items) || report.items.length === 0) errors.push('No lesson-based promotional items were generated.');
if (report.lessonCount !== report.items?.length) errors.push('lessonCount does not match items length.');
const channelKeys = ['youtubeShort','instagram','facebook','linkedin','pinterest'];
const seen = new Set();
for (const [i,item] of (report.items || []).entries()) {
  const lesson = item.lesson || {};
  if (!lesson.title || !lesson.subject || !lesson.grade || !lesson.file) errors.push('Item '+(i+1)+': lesson metadata incomplete.');
  const fingerprint = [lesson.title,lesson.subject,lesson.grade].join('|').toLowerCase();
  if (seen.has(fingerprint)) warnings.push('Duplicate lesson draft: '+lesson.title);
  seen.add(fingerprint);
  for (const key of channelKeys) {
    const channel = item.channels?.[key];
    if (!channel || !Object.values(channel).some(v => typeof v === 'string' && v.trim())) errors.push('Item '+(i+1)+': missing content for '+key+'.');
  }
  if (!item.seo || !item.seo.title || !item.seo.metaDescription || !Array.isArray(item.seo.targetKeywords) || item.seo.targetKeywords.length === 0) errors.push('Item '+(i+1)+': SEO metadata missing or incomplete.');
  if (!item.lessonUrl || !item.lessonUrl.startsWith('https://learnmind-ai.study/content/lessons/')) errors.push('Item '+(i+1)+': direct lesson URL missing or invalid.');
  const allText = JSON.stringify(item.channels || {});
  if (!allText.includes('https://learnmind-ai.study')) errors.push('Item '+(i+1)+': LearnMind.AI destination URL missing.');
  if (allText.length < 250) warnings.push('Item '+(i+1)+': promotional copy appears unusually short.');
}
const lines = ['# Promotion Content Quality Report','', 'Generated: '+new Date().toISOString(), '', '## Summary', '- Draft items: '+(report.items?.length || 0), '- Validation: '+(errors.length ? 'FAILED' : 'PASSED'), '- Warnings: '+warnings.length, '', '## Checks', '- Each draft includes lesson title, subject, grade, and source path', '- Each draft includes all five channel variants\n- SEO title, meta description, target keywords, and direct lesson URL are present', '- LearnMind.AI destination URL is present', '- Draft inventory count matches item count', '', '## Warnings', ...(warnings.length ? warnings.map(x=>'- '+x) : ['- None']), '', '## Errors', ...(errors.length ? errors.map(x=>'- '+x) : ['- None']), '', '> Automated structural validation only. It does not verify educational factual accuracy, platform policy, audience targeting, or creative quality. Human review is required before publishing.'];
fs.writeFileSync(reportPath, lines.join('\n'));
console.log(lines.slice(0,10).join('\n'));
if (errors.length) process.exit(1);
