'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = process.cwd();
const lessonDir = path.join(root, 'content', 'lessons');
const outDir = path.join(root, 'content', 'promotion');
fs.mkdirSync(outDir, { recursive: true });

function walk(dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true })
    .flatMap(e => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)])
    .filter(p => p.endsWith('.json'));
}
function parseFile(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } }
function collect(node, file, acc = []) {
  if (Array.isArray(node)) { node.forEach(n => collect(n, file, acc)); return acc; }
  if (node && typeof node === 'object') {
    const title = node.title || node.lessonTitle || node.name;
    const subject = node.subject || node.course;
    const grade = node.gradeBand || node.grade;
    const desc = node.description || node.desc || node.summary || node.objective;
    if (title && subject && grade) acc.push({
      title: String(title), subject: String(subject), grade: String(grade),
      description: String(desc || ''), file: path.relative(root, file).replaceAll('\\\\','/'),
      slug: String(node.slug || node.id || path.basename(file, '.json')),
      lessonPath: String(node.downloadURL || node.lessonUrl || node.url || '')
    });
    Object.values(node).forEach(v => collect(v, file, acc));
  }
  return acc;
}
function gitDate(file) {
  try { return execFileSync('git', ['log', '-1', '--format=%cs', '--', file], { encoding: 'utf8' }).trim(); }
  catch { return ''; }
}
function changedLessonFiles() {
  const before = process.env.PROMOTION_BASE_SHA, head = process.env.PROMOTION_HEAD_SHA;
  if (!before || !head || before === '0000000000000000000000000000000000000000') return [];
  try {
    return execFileSync('git', ['diff', '--name-only', before, head, '--', 'content/lessons'], { encoding: 'utf8' })
      .split(/\\r?\\n/).filter(p => p.endsWith('.json'));
  } catch (e) { console.warn('Could not calculate changed lesson paths; using recent-window selection.', e.message); return []; }
}

const event = process.env.GITHUB_EVENT_NAME || 'workflow_dispatch';
const windowDays = Math.max(1, Math.min(30, Number(process.env.PROMOTION_WINDOW_DAYS || 7)));
const changed = event === 'push' ? changedLessonFiles() : [];
const cutoff = new Date(Date.now() - windowDays * 86400000).toISOString().slice(0, 10);
const allFiles = walk(lessonDir);
const selectedFiles = changed.length
  ? allFiles.filter(file => changed.includes(path.relative(root, file).replaceAll('\\\\','/')))
  : allFiles.filter(file => { const date = gitDate(file); return date && date >= cutoff; });

const lessons = selectedFiles.flatMap(file => collect(parseFile(file), file))
  .filter((x, i, a) => a.findIndex(y => y.title === x.title && y.grade === x.grade && y.subject === x.subject) === i);

const date = new Date().toISOString().slice(0, 10);
const promotions = lessons.map(l => {
  const lessonPath = l.lessonPath.replace(/^\\/+/, '');
  const lessonUrl = lessonPath.startsWith('content/lessons/')
    ? 'https://learnmind-ai.study/' + lessonPath
    : 'https://learnmind-ai.study/content/lessons/' + l.slug + '.html';
  const subjectTag = l.subject.replace(/[^a-z0-9]/gi, '');
  const gradeLabel = l.grade.replace(/[^a-z0-9–-]/gi, '');
  const shortUrl = 'https://learnmind-ai.study/student-portal.html';
  const channels = {
    youtubeShort: {
      hook: 'One concept to make '+l.subject+' clearer: '+l.title,
      script: 'Need help with '+l.title+'? This LearnMind.AI lesson for '+l.grade+' walks through the concept with clear learning objectives and practice. Build understanding step by step.',
      scenePlan: ['Hook: '+l.title,'Explain one core idea with a simple visual','Show a quick practice prompt','Close with invitation to explore the lesson'],
      cta: 'Explore the lesson: '+lessonUrl,
      description: l.description.slice(0, 500)+'\\nLearn more: '+shortUrl,
      hashtags: ['#LearnMindAI','#Education','#StudyTips','#'+subjectTag]
    },
    instagram: {
      caption: '📘 '+l.title+'\\n\\nA focused '+l.subject+' learning resource for '+l.grade+'. Strengthen your understanding one concept at a time.\\n\\nExplore LearnMind.AI: '+lessonUrl,
      visualIdea: '9:16 vertical educational graphic: clear lesson headline, one simple concept visual, subject and grade label, high-contrast accessible typography.',
      hashtags: ['#LearnMindAI','#Learning','#StudyTips','#'+subjectTag,'#'+gradeLabel]
    },
    facebook: {
      post: '📚 New learning spotlight: '+l.title+' ('+l.subject+' • '+l.grade+'). '+l.description.slice(0,350)+'\\nExplore the lesson: '+lessonUrl+'\\nDiscover more learning resources at '+shortUrl
    },
    linkedin: {
      post: 'Learning spotlight | '+l.subject+' — '+l.title+'\\n\\nLearnMind.AI offers structured educational material for '+l.grade+'. This lesson focuses on: '+l.description.slice(0,400)+'\\n\\nExplore the lesson: '+lessonUrl+'\\n#Education #EdTech #LearnMindAI'
    },
    pinterest: {
      pinTitle: l.title+' | '+l.grade+' '+l.subject+' Study Guide',
      description: 'Study '+l.title+' in '+l.subject+' for '+l.grade+'. Save this learning resource and explore the lesson on LearnMind.AI: '+lessonUrl,
      visualIdea: 'Tall 2:3 pin graphic, title-first layout, concise subject and grade labels, simple educational illustration, brand footer.'
    }
  };
  return { date, lesson: l, lessonUrl, seo: { title: l.title+' | '+l.subject+' | LearnMind.AI', metaDescription: (l.description.trim() || 'Explore '+l.title+' in '+l.subject+' for '+l.grade+' on LearnMind.AI. Build understanding with structured learning objectives and practice.').slice(0,155), targetKeywords: [l.title,l.subject,l.grade,'LearnMind.AI learning resource'] }, channels };
});
const report = { generatedAt: new Date().toISOString(), selection: changed.length ? 'changed lesson files from push' : 'lessons updated in last '+windowDays+' days', windowDays, lessonCount: lessons.length, items: promotions };
fs.writeFileSync(path.join(outDir, 'promotion-drafts.json'), JSON.stringify(report, null, 2));
const md = ['# LearnMind.AI Global Promotion Drafts', 'Generated: '+report.generatedAt, 'Selection: '+report.selection, 'Lessons processed: '+lessons.length, '', '> Drafts only: review accuracy, learner safety, accessibility, and platform rules before publishing. No social platform is auto-posted.'];
for (const p of promotions) {
  md.push('', '## '+p.lesson.title+' — '+p.lesson.subject+' / '+p.lesson.grade, 'Source: '+p.lesson.file, 'Lesson URL: '+p.lessonUrl, '',
    '### SEO metadata', '**SEO title:** '+p.lesson.title+' | '+p.lesson.subject+' | LearnMind.AI',
    '**Meta description:** '+p.lesson.description.slice(0,155), '',
    '### YouTube Shorts', '**Hook:** '+p.channels.youtubeShort.hook, '**Script:** '+p.channels.youtubeShort.script,
    '**Scene plan:**', ...p.channels.youtubeShort.scenePlan.map(x=>'- '+x), '**CTA:** '+p.channels.youtubeShort.cta,
    '**Description:** '+p.channels.youtubeShort.description, '**Hashtags:** '+p.channels.youtubeShort.hashtags.join(' '), '',
    '### Instagram', p.channels.instagram.caption, '**Hashtags:** '+p.channels.instagram.hashtags.join(' '), 'Visual: '+p.channels.instagram.visualIdea, '',
    '### Facebook', p.channels.facebook.post, '', '### LinkedIn', p.channels.linkedin.post, '',
    '### Pinterest', '**Pin:** '+p.channels.pinterest.pinTitle, '**Description:** '+p.channels.pinterest.description, 'Visual: '+p.channels.pinterest.visualIdea);
}
fs.writeFileSync(path.join(outDir, 'promotion-calendar.md'), md.join('\\n'));
console.log('Promotion drafts generated for '+lessons.length+' selected lessons ('+report.selection+').');
