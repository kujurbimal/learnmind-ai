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
  for (const key of ['title','grade','description']) {
    if (typeof data[key] !== 'string' || data[key].trim().length < 8) errors.push(key + ' is missing/too short');
  }
  // Course labels such as Science and English are valid even though they contain fewer than 8 characters.
  if (typeof data.course !== 'string' || data.course.trim().length < 2) errors.push('course is missing/too short');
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
  // First review with the full lesson context. If the model reaches its output token cap,
  // retry once with a compacted lesson payload and a larger response allowance.
  let response = await client.messages.create({
    model: MODEL, max_tokens: 1800,
    messages: [{ role: 'user', content: reviewPrompt }]
  });
  if (response.stop_reason === 'max_tokens') {
    console.warn('Quality review hit max_tokens; retrying once with compact review context.');
    const compactLesson = {
      title: data.title, course: topic.course, grade: topic.grade,
      description: String(data.description || '').slice(0, 700),
      learningObjectives: (data.learningObjectives || []).map(x => String(x).slice(0, 240)),
      lessonSections: (data.lessonSections || []).map(s => ({
        heading: String(s.heading || '').slice(0, 180),
        body: String(s.body || '').slice(0, 900)
      })),
      quiz: (data.quiz || []).map(q => ({
        question: String(q.question || '').slice(0, 400),
        options: (q.options || []).map(x => String(x).slice(0, 240)),
        correctAnswer: String(q.correctAnswer || '').slice(0, 240),
        explanation: String(q.explanation || '').slice(0, 450)
      }))
    };
    const compactPrompt = reviewPrompt.slice(0, reviewPrompt.indexOf('LESSON JSON:')) +
      'LESSON JSON (compact excerpts; assess these excerpts carefully):\\n' + JSON.stringify(compactLesson);
    response = await client.messages.create({
      model: MODEL, max_tokens: 2400,
      messages: [{ role: 'user', content: compactPrompt }]
    });
  }
  const raw = response.content.find(b => b.type === 'text')?.text || '';
  if (response.stop_reason === 'max_tokens') throw new Error('Quality review reached token limit after one compact retry.');
  // Parse JSON defensively: models occasionally wrap the JSON in prose or return
  // rubric scores as numeric strings. Normalize those strings, but do not relax
  // the required rubric fields or the 1–5 score range.
  const cleaned = raw.trim()
    .replace(/^\s*```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/i, '')
    .trim();
  let review;
  try {
    review = JSON.parse(cleaned);
  } catch (error) {
    throw new Error('Quality review returned invalid JSON: ' + error.message);
  }

  const keys = ['accuracy','gradeAppropriateness','objectiveAlignment','clarityAndExamples','quizCorrectness','explanationQuality'];
  if (!review || typeof review !== 'object' || Array.isArray(review) ||
      !review.scores || typeof review.scores !== 'object' || Array.isArray(review.scores)) {
    throw new Error('Quality review is missing the scores object.');
  }

  const normalizedScores = {};
  for (const key of keys) {
    const rawScore = review.scores[key];
    const score = typeof rawScore === 'number' ? rawScore :
      (typeof rawScore === 'string' && rawScore.trim() !== '' ? Number(rawScore) : NaN);
    if (!Number.isInteger(score) || score < 1 || score > 5) {
      throw new Error('Quality review score "' + key + '" must be an integer from 1 to 5; received ' + JSON.stringify(rawScore) + '.');
    }
    normalizedScores[key] = score;
  }

  if (!Array.isArray(review.criticalIssues) ||
      !review.criticalIssues.every(item => typeof item === 'string') ||
      !Array.isArray(review.improvementNotes) ||
      !review.improvementNotes.every(item => typeof item === 'string') ||
      typeof review.summary !== 'string' || !review.summary.trim()) {
    throw new Error('Quality review must include string arrays criticalIssues/improvementNotes and a non-empty summary.');
  }

  const average = Number((keys.reduce((sum,k)=>sum+normalizedScores[k],0)/keys.length).toFixed(2));
  const passed = average >= 4 && keys.every(k => normalizedScores[k] >= 3) && review.criticalIssues.length === 0;
  return { reviewerModel: MODEL, scores: normalizedScores, averageScore: average, criticalIssues: review.criticalIssues,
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
<footer><small>AI-generated educational material. Basic automated checks were applied; learners and educators should verify important facts with trusted curriculum resources.</small></footer><script>(()=>{document.querySelectorAll('.interactive-question').forEach(card=>{const button=card.querySelector('.check-answer');const feedback=card.querySelector('.quiz-feedback');button.addEventListener('click',()=>{const selected=card.querySelector('input[type=radio]:checked');if(!selected){feedback.textContent='Please choose an answer first.';feedback.className='quiz-feedback incorrect';return;}const chosen=card.querySelectorAll('.quiz-option')[Number(selected.value)]?.querySelector('span')?.textContent?.trim();const correct=card.dataset.correct;const ok=chosen===correct;feedback.textContent=ok?'Correct! Well done.':'Not quite. Try again, or reveal the explanation below.';feedback.className='quiz-feedback '+(ok?'correct':'incorrect');card.dataset.checked='true';card.dataset.score=ok?'1':'0';const cards=[...document.querySelectorAll('.interactive-question')];const checked=cards.filter(x=>x.dataset.checked==='true');const panel=document.getElementById('quiz-results');if(checked.length===cards.length){const score=cards.reduce((sum,x)=>sum+Number(x.dataset.score||0),0);const percent=Math.round(score/cards.length*100);panel.textContent='Quiz complete: '+score+'/'+cards.length+' correct ('+percent+'%). Your progress is saved on this browser.';try{const student=localStorage.getItem('lm_current_student')||'guest';const key='lm_quiz_progress_'+student;const saved=JSON.parse(localStorage.getItem(key)||'{}');saved[document.querySelector('header h1')?.textContent||document.title]={course:document.querySelector('header small')?.textContent?.split('·')[1]?.trim()||'Course',score,total:cards.length,percent,completedAt:new Date().toISOString()};localStorage.setItem(key,JSON.stringify(saved));}catch(e){panel.textContent+=' (Browser storage unavailable.)';}}else{panel.textContent='Checked '+checked.length+' of '+cards.length+' questions.';}});});})();</script></body></html>`;
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const date = new Date().toISOString().slice(0,10);
  const indexPath = path.join(OUT, 'index.json');
  let previous = [];
  if (fs.existsSync(indexPath)) {
    try { previous = JSON.parse(fs.readFileSync(indexPath, 'utf8')).lessons || []; } catch {}
  }

  // Batch is deliberately modest: sequential generation/review limits burst cost.
  const requested = Number.parseInt(process.env.BATCH_SIZE || '4', 10);
  const batchSize = Number.isInteger(requested) ? Math.max(1, Math.min(requested, 6)) : 4;
  const week = Math.floor(Date.now() / (7 * 24 * 60 * 60 * 1000));
  const topicPool = [
    { course: 'Mathematics', grade: 'Grades 6–8', topic: 'Fractions, ratios, and proportional reasoning' },
    { course: 'Science', grade: 'Grades 6–8', topic: 'The water cycle and conservation of water' },
    { course: 'Mathematics', grade: 'Grades 9–10', topic: 'Linear equations and interpreting slope' },
    { course: 'Science', grade: 'Grades 9–10', topic: 'Cells, organelles, and how cells function' },
    { course: 'English', grade: 'Grades 6–8', topic: 'Reading comprehension: main idea and supporting evidence' },
    { course: 'Computer Science', grade: 'Grades 9–10', topic: 'Algorithms, sequencing, and simple pseudocode' },
    { course: 'Mathematics', grade: 'Grades 9–10', topic: 'Pythagorean theorem and right triangles' },
    { course: 'Science', grade: 'Grades 6–8', topic: 'Forces, motion, and Newton’s laws at an introductory level' },
    { course: 'English', grade: 'Grades 9–10', topic: 'Writing a clear paragraph with a claim and evidence' },
    { course: 'Computer Science', grade: 'Grades 6–8', topic: 'Variables, data types, and beginner-friendly examples' },
    { course: 'Mathematics', grade: 'Grades 6–8', topic: 'Expressions, order of operations, and integer arithmetic' },
    { course: 'Science', grade: 'Grades 6–8', topic: 'Ecosystems, food webs, and energy flow' },
    { course: 'English', grade: 'Grades 6–8', topic: 'Grammar: parts of speech and sentence construction' },
    { course: 'Computer Science', grade: 'Grades 6–8', topic: 'Decomposition, pattern recognition, and computational thinking' },
    { course: 'Mathematics', grade: 'Grades 9–10', topic: 'Quadratic expressions and factoring fundamentals' },
    { course: 'Science', grade: 'Grades 9–10', topic: 'Atoms, elements, compounds, and the periodic table' },
    { course: 'English', grade: 'Grades 9–10', topic: 'Literary analysis: theme, character, and textual evidence' },
    { course: 'Computer Science', grade: 'Grades 9–10', topic: 'Conditionals, loops, and tracing program logic' },
    { course: 'Mathematics', grade: 'Grades 11–12', topic: 'Differential calculus: limits, derivatives, and applications' },
    { course: 'Mathematics', grade: 'Grades 11–12', topic: 'Integral calculus: antiderivatives and definite integrals' },
    { course: 'Physics', grade: 'Grades 11–12', topic: 'Kinematics, Newtonian mechanics, and conservation laws' },
    { course: 'Chemistry', grade: 'Grades 11–12', topic: 'Chemical bonding, molecular structure, and periodic trends' },
    { course: 'Biology', grade: 'Grades 11–12', topic: 'Genetics: inheritance, DNA, and gene expression' },
    { course: 'English', grade: 'Grades 11–12', topic: 'Analytical writing: thesis, evidence, and argument structure' },
    { course: 'Computer Science', grade: 'Grades 11–12', topic: 'Python data structures, algorithms, and complexity fundamentals' }
  ];
  const topicKey = t => [t.course, t.grade, slugify(t.topic)].join('|');
  const words = value => new Set(slugify(value).split('-').filter(w => w.length > 3));
  function isAlreadyPublished(topic) {
    const key = topicKey(topic);
    const wanted = words(topic.topic);
    return previous.some(record => {
      if (record.topicKey === key) return true;
      const title = record.title || record.slug || '';
      const existing = words(title);
      if (!wanted.size || !existing.size) return false;
      const overlap = [...wanted].filter(w => existing.has(w)).length / wanted.size;
      return record.course === topic.course && record.grade === topic.grade && overlap >= 0.7;
    });
  }
  // Coverage-aware selection: favor course/grade combinations with the fewest published lessons.
  // Counts are updated in-memory as topics are selected so one batch itself remains balanced.
  const selected = [];
  const courseCounts = new Map();
  const gradeCounts = new Map();
  const pairCounts = new Map();
  const pairKey = t => t.course + '|' + t.grade;
  for (const item of previous) {
    courseCounts.set(item.course, (courseCounts.get(item.course) || 0) + 1);
    gradeCounts.set(item.grade, (gradeCounts.get(item.grade) || 0) + 1);
    const key = pairKey(item);
    pairCounts.set(key, (pairCounts.get(key) || 0) + 1);
  }
  const requestedGradeBand = process.env.GRADE_BAND || 'all';
  const gradeBandPool = requestedGradeBand === 'all' ? topicPool : topicPool.filter(t => t.grade === requestedGradeBand);
  if (requestedGradeBand !== 'all' && !gradeBandPool.length) {
    console.error('Unknown or empty grade band:', requestedGradeBand);
    process.exit(1);
  }
  console.log('Grade band scope:', requestedGradeBand, '| topics available:', gradeBandPool.length);
  const eligible = gradeBandPool.filter(candidate => !isAlreadyPublished(candidate));
  while (selected.length < batchSize && eligible.length) {
    eligible.sort((a, b) => {
      const score = t => (courseCounts.get(t.course) || 0) * 2 +
        (gradeCounts.get(t.grade) || 0) +
        (pairCounts.get(pairKey(t)) || 0) * 2;
      const diff = score(a) - score(b);
      if (diff) return diff;
      return (gradeBandPool.indexOf(a) - week % gradeBandPool.length + gradeBandPool.length) % gradeBandPool.length -
        (gradeBandPool.indexOf(b) - week % gradeBandPool.length + gradeBandPool.length) % gradeBandPool.length;
    });
    const candidate = eligible.shift();
    selected.push(candidate);
    courseCounts.set(candidate.course, (courseCounts.get(candidate.course) || 0) + 1);
    gradeCounts.set(candidate.grade, (gradeCounts.get(candidate.grade) || 0) + 1);
    const key = pairKey(candidate);
    pairCounts.set(key, (pairCounts.get(key) || 0) + 1);
  }
  if (!selected.length) {
    console.log('All topics in the current rotation are already published; no duplicate lesson generated.');
    process.exit(0);
  }

  const records = [];
  const failures = [];
  for (const topic of selected) {
    console.log('Batch topic:', topic.course, '|', topic.grade, '|', topic.topic);
    const prompt = `Create one well-structured, age-appropriate educational lesson for LearnMind AI. Topic: ${topic.topic}. Course: ${topic.course}. Grade: ${topic.grade}. Date context: ${date}.
Return ONLY valid JSON with keys: title, course, grade, description, learningObjectives (3–5 strings), lessonSections (3–6 objects with heading and body), quiz (exactly 5 objects with question, options (exactly 4 distinct strings), correctAnswer (exactly matching one option), explanation). IMPORTANT: course must be exactly the supplied Course value (““${topic.course}””) and grade must be exactly the supplied Grade value (“${topic.grade}”). Never omit course or grade.
Write original instructional explanations, clear examples, accessible language, and accurate conventional curriculum material. Do not fabricate citations, statistics, quotations, or claims about the platform. Avoid unsafe instructions and personal data. Do not use HTML or markdown in JSON strings. Ensure answer keys are correct and explanations teach the concept.`;
    try {
      const response = await client.messages.create({
        model: MODEL, max_tokens: 8000,
        messages: [{ role: 'user', content: prompt }]
      });
      const rawText = response.content.find(b => b.type === 'text')?.text || '';
      if (response.stop_reason === 'max_tokens') throw new Error('Model output reached its token limit.');
      const cleanedText = rawText.trim().replaceAll('```json', '').replaceAll('```', '').trim();
      const parsed = JSON.parse(cleanedText);
      // The selected topic metadata is authoritative; repair omitted/blank model fields deterministically.
      if (typeof parsed.course !== 'string' || parsed.course.trim().length < 8) parsed.course = topic.course;
      if (typeof parsed.grade !== 'string' || parsed.grade.trim().length < 8) parsed.grade = topic.grade;
      const errors = validate(parsed);
      if (errors.length) throw new Error('Content validation failed: ' + errors.join('; '));

      const qualityReport = await reviewQuality(parsed, topic);
      console.log('AI quality review:', qualityReport.result, '| score:', qualityReport.averageScore, '| critical issues:', qualityReport.criticalIssues.length);
      if (qualityReport.result !== 'passed') throw new Error('AI quality threshold not met; lesson withheld.');
      const slug = date + '-' + slugify(parsed.title);
      if (previous.some(x => x.slug === slug) || records.some(x => x.slug === slug)) {
        console.log('Duplicate slug detected; withholding lesson:', slug);
        continue;
      }
      const record = {
        id: slug, slug, title: parsed.title, course: topic.course, grade: topic.grade, topic: topic.topic, topicKey: topicKey(topic),
        desc: parsed.description, type: 'notes', access: 'all',
        uploadedAt: new Date().toISOString(), downloadURL: 'content/lessons/' + slug + '.html',
        qaStatus: 'passed-ai-quality-and-structural-checks', qualityScore: qualityReport.averageScore, qualityRubric: qualityReport.scores, source: 'automated-ai-generation'
      };
      fs.writeFileSync(path.join(OUT, slug + '.html'), renderLesson(parsed, topic, slug, date), 'utf8');
      records.push(record);
      fs.writeFileSync(path.join(OUT, 'quality-report-' + slug + '.json'), JSON.stringify({ lessonTitle: parsed.title, topic: topic.topic, grade: topic.grade, ...qualityReport }, null, 2) + '\n', 'utf8');
      console.log('Lesson staged:', slug);
    } catch (error) {
      failures.push({ topic: topic.topic, course: topic.course, grade: topic.grade, error: error.message });
      console.error('Topic failed:', topic.topic, '|', error.message);
    }
  }

  const lessons = [...records, ...previous].slice(0, 100);
  const expectedCourseGradePairs = [...new Set(topicPool.map(t => t.course + '|' + t.grade))].sort();
  const publishedCourseGradePairs = new Set(lessons.filter(x => x.course && x.grade).map(x => x.course + '|' + x.grade));
  const coveredCourseGradePairs = expectedCourseGradePairs.filter(key => publishedCourseGradePairs.has(key));
  const missingCourseGradePairs = expectedCourseGradePairs.filter(key => !publishedCourseGradePairs.has(key));
  const coverage = {
    totalLessons: lessons.length,
    byCourse: Object.fromEntries([...new Set(lessons.map(x => x.course).filter(Boolean))].sort().map(course =>
      [course, lessons.filter(x => x.course === course).length])),
    byGrade: Object.fromEntries([...new Set(lessons.map(x => x.grade).filter(Boolean))].sort().map(grade =>
      [grade, lessons.filter(x => x.grade === grade).length])),
    byCourseGrade: Object.fromEntries([...new Set(lessons.filter(x => x.course && x.grade).map(x => x.course + '|' + x.grade))].sort().map(key =>
      [key, lessons.filter(x => x.course + '|' + x.grade === key).length])),
    curriculumExpansion: {
      expectedCourseGradePairs: expectedCourseGradePairs.length,
      coveredCourseGradePairs: coveredCourseGradePairs.length,
      coveragePercent: expectedCourseGradePairs.length ? Number((coveredCourseGradePairs.length / expectedCourseGradePairs.length * 100).toFixed(1)) : 0,
      missingCourseGradePairs,
      goal: 'At least one published lesson for each subject × grade band in the current topic rotation'
    },
    updatedAt: new Date().toISOString()
  };
  fs.writeFileSync(indexPath, JSON.stringify({
    schemaVersion: 1, generatedAt: new Date().toISOString(),
    note: 'AI generated; structural and automated rubric checks applied. Educator review is recommended.',
    coverage, lessons
  }, null, 2) + '\n', 'utf8');
  fs.writeFileSync(path.join(OUT, 'quality-report.json'), JSON.stringify({
    generatedAt: new Date().toISOString(), requestedBatchSize: batchSize,
    publishedCount: records.length, failedCount: failures.length, failures,
    published: records.map(r => ({ title: r.title, course: r.course, grade: r.grade, slug: r.slug, qualityScore: r.qualityScore }))
  }, null, 2) + '\n', 'utf8');
  console.log('Batch complete | published:', records.length, '| failed/withheld:', failures.length, '| feed count:', lessons.length);
  if (records.length === 0 && failures.length) process.exit(1);
})().catch(err => {
  console.error('Education content pipeline failed:', err.message);
  process.exit(1);
});
