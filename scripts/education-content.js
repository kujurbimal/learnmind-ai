'use strict';

const Anthropic = require('@anthropic-ai/sdk');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'content', 'lessons');
const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';
const apiKey = process.env.ANTHROPIC_API_KEY;
if (!apiKey) {
  console.error('Missing ANTHROPIC_API_KEY GitHub Actions secret.');
  process.exit(1);
}
const client = new Anthropic({ apiKey });

const TOPICS = [
  { course: 'Mathematics', grade: 'Grades 6–8', topic: 'Fractions, ratios, and proportional reasoning' },
  { course: 'Science', grade: 'Grades 6–8', topic: 'The water cycle and conservation of water' },
  { course: 'Mathematics', grade: 'Grades 9–10', topic: 'Linear equations and interpreting slope' },
  { course: 'Science', grade: 'Grades 9–10', topic: 'Cells, organelles, and how cells function' },
  { course: 'English', grade: 'Grades 6–8', topic: 'Reading comprehension: main idea and supporting evidence' },
  { course: 'Computer Science', grade: 'Grades 9–10', topic: 'Algorithms, sequencing, and simple pseudocode' },
  { course: 'Mathematics', grade: 'Grades 9–10', topic: 'Pythagorean theorem and right triangles' },
  { course: 'Science', grade: 'Grades 6–8', topic: 'Forces, motion, and Newton’s laws at an introductory level' },
  { course: 'English', grade: 'Grades 9–10', topic: 'Writing a clear paragraph with a claim and evidence' },
  { course: 'Computer Science', grade: 'Grades 6–8', topic: 'Variables, data types, and beginner-friendly examples' }
];

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  }[ch]));
}
function slugify(value) {
  return value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 64);
}
function validate(data) {
  const errors = [];
  for (const key of ['title','course','grade','description']) {
    if (typeof data[key] !== 'string' || data[key].trim().length < 8) errors.push(key + ' is missing/too short');
  }
  if (!Array.isArray(data.learningObjectives) || data.learningObjectives.length < 3 || data.learningObjectives.length > 5) errors.push('learningObjectives must contain 3–5 items');
  if (!Array.isArray(data.lessonSections) || data.lessonSections.length < 3 || data.lessonSections.length > 6) errors.push('lessonSections must contain 3–6 sections');
  if (!Array.isArray(data.quiz) || data.quiz.length !== 5) errors.push('quiz must contain exactly 5 questions');
  if (Array.isArray(data.lessonSections)) data.lessonSections.forEach((s,i) => {
    if (!s || typeof s.heading !== 'string' || s.heading.length < 3 || typeof s.body !== 'string' || s.body.length < 100) errors.push('lesson section ' + (i+1) + ' is incomplete');
  });
  if (Array.isArray(data.quiz)) data.quiz.forEach((q,i) => {
    if (!q || typeof q.question !== 'string' || q.question.length < 12 ||
        !Array.isArray(q.options) || q.options.length !== 4 ||
        !q.options.every(o => typeof o === 'string' && o.length > 0) ||
        new Set(q.options).size !== 4 ||
        !q.options.includes(q.correctAnswer) ||
        typeof q.explanation !== 'string' || q.explanation.length < 20) {
      errors.push('quiz question ' + (i+1) + ' failed validation');
    }
  });
  return errors;
}
async function reviewQuality(data, topic) {
  const reviewPrompt = `You are an independent educational quality reviewer. Review this proposed lesson for LearnMind AI.
Evaluate: factual/conceptual accuracy, grade-level appropriateness, alignment to learning objectives, instructional clarity/examples, quiz correctness and ambiguity, and quality of explanations.
Return ONLY valid JSON with:
{
  "scores": {
    "accuracy": 1-5,
    "gradeAppropriateness": 1-5,
    "objectiveAlignment": 1-5,
    "clarityAndExamples": 1-5,
    "quizCorrectness": 1-5,
    "explanationQuality": 1-5
  },
  "criticalIssues": ["specific material errors or learner-harming issues; empty if none"],
  "improvementNotes": ["brief concrete notes; may be empty"],
  "summary": "one concise sentence"
}
Use integer scores. 5=excellent, 4=strong, 3=adequate but needs improvement, 2=weak, 1=seriously flawed. Flag factual errors, incorrect answer keys, misleading explanations, or unsuitable material as critical. Be conservative and do not infer correctness from confident wording.
LESSON JSON:
${JSON.stringify({title:data.title,course:topic.course,grade:topic.grade,description:data.description,learningObjectives:data.learningObjectives,lessonSections:data.lessonSections,quiz:data.quiz})}`;
  const response = await client.messages.create({
    model: MODEL, max_tokens: 1800,
    messages: [{ role: 'user', content: reviewPrompt }]
  });
  const raw = response.content.find(b => b.type === 'text')?.text || '';
  if (response.stop_reason === 'max_tokens') throw new Error('Quality review reached token limit.');
  const cleaned = raw.trim().replaceAll('```json', '').replaceAll('```', '').trim();
  const review = JSON.parse(cleaned);
  const keys = ['accuracy','gradeAppropriateness','objectiveAlignment','clarityAndExamples','quizCorrectness','explanationQuality'];
  if (!review.scores || keys.some(k => !Number.isInteger(review.scores[k]) || review.scores[k] < 1 || review.scores[k] > 5) ||
      !Array.isArray(review.criticalIssues) || !Array.isArray(review.improvementNotes) || typeof review.summary !== 'string') {
    throw new Error('Quality review returned invalid rubric structure.');
  }
  const average = Number((keys.reduce((sum,k)=>sum+review.scores[k],0)/keys.length).toFixed(2));
  const passed = average >= 4 && keys.every(k => review.scores[k] >= 3) && review.criticalIssues.length === 0;
  return { reviewerModel: MODEL, scores: review.scores, averageScore: average, criticalIssues: review.criticalIssues,
    improvementNotes: review.improvementNotes, summary: review.summary, threshold: 'average >= 4.0; every rubric category >= 3; zero critical issues',
    result: passed ? 'passed' : 'needs-review', reviewedAt: new Date().toISOString() };
}

function renderLesson(data, topic, slug, date) {
  const objectives = data.learningObjectives.map(x => '<li>' + escapeHtml(x) + '</li>').join('\n');
  const sections = data.lessonSections.map(s =>
    '<section><h2>' + escapeHtml(s.heading) + '</h2><p>' + escapeHtml(s.body).replace(/\n/g, '<br>') + '</p></section>'
  ).join('\n');
  const quiz = data.quiz.map((q,i) => '<article class="question interactive-question" data-correct="' + escapeHtml(q.correctAnswer) + '"><h3>' + (i+1) + '. ' + escapeHtml(q.question) + '</h3><fieldset><legend>Choose one answer</legend>' +
    q.options.map((o,j) => '<label class="quiz-option"><input type="radio" name="q' + i + '" value="' + j + '"><span>' + escapeHtml(o) + '</span></label>').join('') +
    '</fieldset><button type="button" class="check-answer">Check answer</button><p class="quiz-feedback" aria-live="polite"></p><details><summary>Reveal answer and explanation</summary><p><strong>Answer:</strong> ' +
    escapeHtml(q.correctAnswer) + '</p><p>' + escapeHtml(q.explanation) + '</p></details></article>').join('\\n');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(data.title)} | LearnMind AI</title><meta name="description" content="${escapeHtml(data.description)}">
<style>body{font:17px/1.7 system-ui,sans-serif;max-width:850px;margin:2rem auto;padding:0 1rem;color:#182033}header{background:#eef2ff;padding:1.5rem;border-radius:16px}h1{line-height:1.2}section,.question{padding:1rem 0;border-bottom:1px solid #ddd}li{margin:.4rem 0}details{background:#f5f7fb;padding:.8rem;border-radius:8px}small{color:#586174}.back{display:inline-block;margin:1rem 0}.quiz-option{display:flex;gap:.6rem;align-items:flex-start;padding:.55rem .7rem;margin:.35rem 0;background:#f5f7fb;border-radius:8px;cursor:pointer}.quiz-option input{margin-top:.35rem}.check-answer{border:0;border-radius:8px;background:#334e9b;color:#fff;padding:.65rem 1rem;font-weight:600;cursor:pointer}.quiz-feedback{font-weight:600;min-height:1.5em;margin:.6rem 0}.quiz-feedback.correct{color:#15803d}.quiz-feedback.incorrect{color:#b91c1c}fieldset{border:0;margin:.5rem 0}legend{font-size:.9rem;font-weight:600;margin-bottom:.4rem}</style></head><body>
<a class="back" href="../../student-portal.html">← Back to Student Portal</a><header><small>LearnMind AI · ${escapeHtml(topic.course)} · ${escapeHtml(topic.grade)} · ${escapeHtml(date)}</small><h1>${escapeHtml(data.title)}</h1><p>${escapeHtml(data.description)}</p></header>
<section><h2>Learning objectives</h2><ul>${objectives}</ul></section>${sections}<section><h2>Practice quiz</h2><p>Try each question before revealing the answer.</p>${quiz}<div id="quiz-results" role="status" style="margin-top:1rem;padding:1rem;background:#eef2ff;border-radius:10px">Answer all questions and check each one to record your score.</div></section>
<footer><small>AI-generated educational material. Basic automated checks were applied; learners and educators should verify important facts with trusted curriculum resources.</small></footer><script type="module" src="../../js/quiz-cloud-progress.js"></script><script>(()=>{document.querySelectorAll('.interactive-question').forEach(card=>{const button=card.querySelector('.check-answer');const feedback=card.querySelector('.quiz-feedback');button.addEventListener('click',()=>{const selected=card.querySelector('input[type=radio]:checked');if(!selected){feedback.textContent='Please choose an answer first.';feedback.className='quiz-feedback incorrect';return;}const chosen=card.querySelectorAll('.quiz-option')[Number(selected.value)]?.querySelector('span')?.textContent?.trim();const correct=card.dataset.correct;const ok=chosen===correct;feedback.textContent=ok?'Correct! Well done.':'Not quite. Try again, or reveal the explanation below.';feedback.className='quiz-feedback '+(ok?'correct':'incorrect');card.dataset.checked='true';card.dataset.score=ok?'1':'0';const cards=[...document.querySelectorAll('.interactive-question')];const checked=cards.filter(x=>x.dataset.checked==='true');const panel=document.getElementById('quiz-results');if(checked.length===cards.length){const score=cards.reduce((sum,x)=>sum+Number(x.dataset.score||0),0);const percent=Math.round(score/cards.length*100);panel.textContent='Quiz complete: '+score+'/'+cards.length+' correct ('+percent+'%). Your progress is saved on this browser.';const record={lessonId:'${slug}',title:document.querySelector('header h1')?.textContent||document.title,course:'${escapeHtml(topic.course)}',grade:'${escapeHtml(topic.grade)}',score,total:cards.length,percent,completedAt:new Date().toISOString()};if(typeof window.learnMindSaveQuizProgress==='function'){window.learnMindSaveQuizProgress(record).then(result=>{panel.textContent+=' '+(result.cloud?'Progress synced to your account.':result.local?'Progress saved on this browser.':'Progress could not be saved.');}).catch(()=>{panel.textContent+=' Progress sync failed.';});}else{try{const key='lm_quiz_progress_'+(localStorage.getItem('lm_current_student')||'guest');const saved=JSON.parse(localStorage.getItem(key)||'{}');saved[record.title]=record;localStorage.setItem(key,JSON.stringify(saved));panel.textContent+=' Progress saved on this browser.';}catch(e){panel.textContent+=' Browser storage unavailable.';}}}else{panel.textContent='Checked '+checked.length+' of '+cards.length+' questions.';}});});})();</script></body></html>`;
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const week = Math.floor(Date.now() / (7 * 24 * 60 * 60 * 1000));
  const topic = TOPICS[week % TOPICS.length];
  const date = new Date().toISOString().slice(0,10);
  const prompt = `Create one well-structured, age-appropriate educational lesson for LearnMind AI. Topic: ${topic.topic}. Course: ${topic.course}. Grade: ${topic.grade}. Date context: ${date}.
Return ONLY valid JSON with keys: title, course, grade, description, learningObjectives (3–5 strings), lessonSections (3–6 objects with heading and body), quiz (exactly 5 objects with question, options (exactly 4 distinct strings), correctAnswer (exactly matching one option), explanation).
Write original instructional explanations, clear examples, accessible language, and accurate conventional curriculum material. Do not fabricate citations, statistics, quotations, or claims about the platform. Avoid unsafe instructions and personal data. Do not use HTML or markdown in JSON strings. Ensure answer keys are correct and explanations teach the concept.`;
  const response = await client.messages.create({
    model: MODEL, max_tokens: 8000,
    messages: [{ role: 'user', content: prompt }]
  });
  const rawText = response.content.find(b => b.type === 'text')?.text || '';
  if (response.stop_reason === 'max_tokens') {
    console.error('Model output reached its token limit; increase max_tokens or shorten lesson output.');
    process.exit(1);
  }
  const cleanedText = rawText.trim().replaceAll('```json', '').replaceAll('```', '').trim();
  let parsed;
  try {
    parsed = JSON.parse(cleanedText);
  } catch (parseError) {
    console.error('Model returned incomplete/invalid JSON:', parseError.message);
    console.error('Output length:', cleanedText.length, 'characters; stop reason:', response.stop_reason);
    process.exit(1);
  }
  const errors = validate(parsed);
  if (errors.length) {
    console.error('Content validation failed:', errors.join('; '));
    process.exit(1);
  }
  const qualityReport = await reviewQuality(parsed, topic);
  fs.writeFileSync(path.join(OUT, 'quality-report.json'), JSON.stringify({ lessonTitle: parsed.title, topic: topic.topic, grade: topic.grade, ...qualityReport }, null, 2) + '\n', 'utf8');
  console.log('AI quality review:', qualityReport.result, '| score:', qualityReport.averageScore, '| critical issues:', qualityReport.criticalIssues.length);
  if (qualityReport.result !== 'passed') {
    console.error('Quality threshold not met; lesson will not be published.');
    process.exit(1);
  }
  const slug = date + '-' + slugify(parsed.title);
  const record = {
    id: slug, slug, title: parsed.title, course: topic.course, grade: topic.grade,
    desc: parsed.description, type: 'notes', access: 'all',
    uploadedAt: new Date().toISOString(), downloadURL: 'content/lessons/' + slug + '.html',
    qaStatus: 'passed-ai-quality-and-structural-checks', qualityScore: qualityReport.averageScore, qualityRubric: qualityReport.scores, source: 'automated-ai-generation'
  };
  const lessonPath = path.join(OUT, slug + '.html');
  fs.writeFileSync(lessonPath, renderLesson(parsed, topic, slug, date), 'utf8');

  const indexPath = path.join(OUT, 'index.json');
  let previous = [];
  if (fs.existsSync(indexPath)) {
    try { previous = JSON.parse(fs.readFileSync(indexPath, 'utf8')).lessons || []; } catch {}
  }
  const lessons = [record, ...previous.filter(x => x.slug !== slug)].slice(0, 100);
  fs.writeFileSync(indexPath, JSON.stringify({
    schemaVersion: 1, generatedAt: new Date().toISOString(),
    note: 'AI generated; structural QA passed. Educator review is recommended.',
    lessons
  }, null, 2) + '\n', 'utf8');
  console.log('Generated lesson:', slug, '| Structural checks passed | Feed count:', lessons.length);
})().catch(err => {
  console.error('Education content pipeline failed:', err.message);
  process.exit(1);
});
