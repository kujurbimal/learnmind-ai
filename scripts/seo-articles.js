'use strict';

const Anthropic = require('@anthropic-ai/sdk');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'articles');
const MODEL = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';
const apiKey = process.env.ANTHROPIC_API_KEY;
if (!apiKey) {
  console.error('Missing ANTHROPIC_API_KEY GitHub Actions secret.');
  process.exit(1);
}
const client = new Anthropic({ apiKey });

const TOPICS = [
  { category: 'Mathematics', topic: 'How students can understand fractions, ratios, and proportions with practical examples', audience: 'Grades 6–8' },
  { category: 'Science', topic: 'The water cycle explained for middle-school students, with everyday examples', audience: 'Grades 6–8' },
  { category: 'Computer Science', topic: 'A beginner-friendly guide to algorithms, flowcharts, and pseudocode', audience: 'Grades 6–10' },
  { category: 'Study Skills', topic: 'Evidence-based study strategies: retrieval practice, spaced learning, and self-testing', audience: 'Grades 6–10' },
  { category: 'English', topic: 'How to identify a main idea and support it with evidence when reading', audience: 'Grades 6–8' },
  { category: 'Mathematics', topic: 'Linear equations and slope explained with real-world examples', audience: 'Grades 9–10' },
  { category: 'Science', topic: 'Cells and organelles: an introductory learning guide', audience: 'Grades 6–8' },
  { category: 'Digital Learning', topic: 'How parents can support safe, balanced AI-assisted learning at home', audience: 'Parents and educators' }
];

function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function slugify(s) {
  return s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,72);
}
function validate(d) {
  const errors=[];
  for (const k of ['title','metaDescription','excerpt','category']) {
    if (typeof d[k] !== 'string' || d[k].trim().length < (k==='metaDescription'?50:8)) errors.push(k+' missing/too short');
  }
  if (!Array.isArray(d.keywords) || d.keywords.length < 4 || d.keywords.length > 8) errors.push('keywords must be 4–8 strings');
  if (!Array.isArray(d.sections) || d.sections.length < 5 || d.sections.length > 9) errors.push('sections must be 5–9');
  if (Array.isArray(d.sections)) d.sections.forEach((s,i)=>{
    if (!s || typeof s.heading!=='string' || s.heading.length<4 || !Array.isArray(s.paragraphs) || s.paragraphs.length<2 || !s.paragraphs.every(p=>typeof p==='string'&&p.length>=80)) errors.push('section '+(i+1)+' incomplete');
  });
  if (!Array.isArray(d.faq) || d.faq.length<3 || d.faq.length>5 || !d.faq.every(f=>f&&typeof f.question==='string'&&f.question.length>8&&typeof f.answer==='string'&&f.answer.length>40)) errors.push('FAQ must have 3–5 valid entries');
  return errors;
}
function renderArticle(d, topic, slug, date) {
  const canonical='https://learnmind-ai.study/articles/'+slug+'.html';
  const sections=d.sections.map(s=>'<section><h2>'+esc(s.heading)+'</h2>'+s.paragraphs.map(p=>'<p>'+esc(p)+'</p>').join('')+'</section>').join('\n');
  const faq=d.faq.map(f=>'<details><summary>'+esc(f.question)+'</summary><p>'+esc(f.answer)+'</p></details>').join('\n');
  const keywords=d.keywords.map(esc).join(', ');
  const jsonLd={ '@context':'https://schema.org','@type':'Article',headline:d.title,description:d.metaDescription,datePublished:date,dateModified:date,author:{'@type':'Organization',name:'LearnMind AI'},publisher:{'@type':'Organization',name:'LearnMind AI'},mainEntityOfPage:canonical,keywords:d.keywords };
  const faqLd={'@context':'https://schema.org','@type':'FAQPage',mainEntity:d.faq.map(f=>({'@type':'Question',name:f.question,acceptedAnswer:{'@type':'Answer',text:f.answer}}))};
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(d.title)} | LearnMind AI</title><meta name="description" content="${esc(d.metaDescription)}"><meta name="keywords" content="${keywords}"><link rel="canonical" href="${canonical}">
<meta property="og:type" content="article"><meta property="og:title" content="${esc(d.title)}"><meta property="og:description" content="${esc(d.metaDescription)}"><meta property="og:url" content="${canonical}">
<script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g,'\\u003c')}</script><script type="application/ld+json">${JSON.stringify(faqLd).replace(/</g,'\\u003c')}</script>
<style>body{font:18px/1.75 system-ui,sans-serif;max-width:820px;margin:2rem auto;padding:0 1.2rem;color:#172033}header{background:#eef2ff;padding:1.6rem;border-radius:16px}h1{font-size:clamp(2rem,5vw,3rem);line-height:1.2}h2{margin-top:2rem}p{margin:1rem 0}.meta{color:#5b6475;font-size:.9rem}details{background:#f4f6fa;padding:1rem;margin:.7rem 0;border-radius:8px}summary{font-weight:600;cursor:pointer}a{color:#3b50d9}footer{border-top:1px solid #ddd;margin-top:3rem;padding-top:1rem;font-size:.85rem;color:#5b6475}</style></head><body>
<a href="index.html">← LearnMind AI articles</a><header><p class="meta">LearnMind AI · ${esc(topic.category)} · ${esc(topic.audience)} · ${date}</p><h1>${esc(d.title)}</h1><p>${esc(d.excerpt)}</p></header>
${sections}<section><h2>Frequently asked questions</h2>${faq}</section><footer><p>Educational article generated with AI and passed automated structural checks. Content is for general learning; educators and readers should verify important facts with trusted curriculum sources.</p><p><a href="../student-portal.html">Visit the Student Portal</a> · <a href="../index.html">LearnMind AI home</a></p></footer></body></html>`;
}
function renderIndex(articles, date) {
  const cards=articles.map(a=>'<article><p class="meta">'+esc(a.category)+' · '+esc(a.publishedAt)+'</p><h2><a href="'+esc(a.url)+'">'+esc(a.title)+'</a></h2><p>'+esc(a.excerpt)+'</p><p class="meta">Topics: '+esc((a.keywords||[]).slice(0,4).join(', '))+'</p></article>').join('\n');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Learning Articles & Study Guides | LearnMind AI</title><meta name="description" content="AI-assisted educational guides, study skills, and subject explainers for students, parents, and educators."><link rel="canonical" href="https://learnmind-ai.study/articles/"><style>body{font:17px/1.7 system-ui,sans-serif;max-width:900px;margin:2rem auto;padding:0 1rem;color:#172033}header{background:#eef2ff;padding:1.5rem;border-radius:16px}article{padding:1.3rem 0;border-bottom:1px solid #ddd}h1{line-height:1.2}.meta{color:#5b6475;font-size:.9rem}a{color:#3b50d9}</style></head><body><a href="../index.html">← LearnMind AI home</a><header><h1>Learning Articles & Study Guides</h1><p>Clear, student-friendly explainers and learning resources from LearnMind AI.</p><p class="meta">Library refreshed ${date}</p></header>${cards||'<p>New articles are being prepared.</p>'}<footer><p><a href="../student-portal.html">Explore Student Portal</a></p></footer></body></html>`;
}

(async()=>{
  fs.mkdirSync(OUT,{recursive:true});
  const week=Math.floor(Date.now()/(7*24*60*60*1000));
  const topic=TOPICS[week%TOPICS.length];
  const date=new Date().toISOString().slice(0,10);
  const prompt=`Write one original, useful, SEO-friendly educational article for LearnMind AI. Topic: ${topic.topic}. Category: ${topic.category}. Intended audience: ${topic.audience}. Date: ${date}.
Return ONLY valid JSON with keys title (specific, not clickbait), metaDescription (50–160 characters), excerpt (2–3 sentences), category, keywords (4–8 strings), sections (5–9 objects: heading, paragraphs array with 2–3 substantive paragraphs each, every paragraph 80+ characters), faq (3–5 objects question and answer).
Use clear age-appropriate language, correct conventional educational material, practical examples, helpful but not keyword-stuffed phrasing. No invented citations, statistics, fabricated testimonials, medical/legal advice, or HTML/Markdown. Do not claim LearnMind AI features that are not confirmed. Avoid personal data. Provide accurate FAQ answers.`;
  const response=await client.messages.create({model:MODEL,max_tokens:10000,messages:[{role:'user',content:prompt}]});
  const raw=response.content.find(b=>b.type==='text')?.text||'';
  if(response.stop_reason==='max_tokens'){console.error('Article output hit token limit.');process.exit(1);}
  let data;
  try{data=JSON.parse(raw.trim().replaceAll('```json','').replaceAll('```','').trim());}
  catch(e){console.error('Invalid/incomplete JSON:',e.message,'chars:',raw.length,'stop:',response.stop_reason);process.exit(1);}
  const errors=validate(data);
  if(errors.length){console.error('Article validation failed:',errors.join('; '));process.exit(1);}
  const slug=date+'-'+slugify(data.title);
  const filename=slug+'.html';
  fs.writeFileSync(path.join(OUT,filename),renderArticle(data,topic,slug,date),'utf8');
  const indexPath=path.join(OUT,'index.json');
  let previous=[];if(fs.existsSync(indexPath)){try{previous=JSON.parse(fs.readFileSync(indexPath,'utf8')).articles||[];}catch{}}
  const entry={slug,title:data.title,excerpt:data.excerpt,category:topic.category,audience:topic.audience,keywords:data.keywords,publishedAt:date,url:filename,qaStatus:'passed-structural-checks'};
  const articles=[entry,...previous.filter(a=>a.slug!==slug)].slice(0,100);
  fs.writeFileSync(indexPath,JSON.stringify({schemaVersion:1,generatedAt:new Date().toISOString(),note:'AI-generated; automated structural checks passed. Editorial review is recommended.',articles},null,2)+'\n','utf8');
  fs.writeFileSync(path.join(OUT,'index.html'),renderIndex(articles,date),'utf8');
  const urls=articles.map(a=>'  <url><loc>https://learnmind-ai.study/articles/'+esc(a.url)+'</loc><lastmod>'+esc(a.publishedAt)+'</lastmod></url>').join('\n');
  fs.writeFileSync(path.join(ROOT,'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://learnmind-ai.study/</loc></url><url><loc>https://learnmind-ai.study/student-portal.html</loc></url><url><loc>https://learnmind-ai.study/articles/</loc></url>\n${urls}\n</urlset>\n`,'utf8');
  console.log('Published article candidate:',slug,'| QA passed | library size:',articles.length);
})().catch(e=>{console.error('SEO article pipeline failed:',e.message);process.exit(1);});
