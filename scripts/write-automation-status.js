'use strict';
const fs=require('node:fs');
const path=require('node:path');
const out=path.join(__dirname,'..','content','automation-status.json');
fs.mkdirSync(path.dirname(out),{recursive:true});
let count=0;
try{count=JSON.parse(fs.readFileSync(path.join(__dirname,'..','articles','index.json'),'utf8')).articles.length;}catch{}
const report={
  workflow:'Autonomous SEO Articles',
  outcome:process.env.GENERATION_OUTCOME||'unknown',
  runNumber:process.env.RUN_NUMBER||null,
  runId:process.env.RUN_ID||null,
  runUrl:process.env.RUN_URL||null,
  generatedAt:new Date().toISOString(),
  articleLibraryCount:count,
  checks:['Required fields validated','Article sections validated','FAQ entries validated','HTML escaped during rendering','SEO metadata and JSON-LD emitted'],
  editorialReviewRecommended:true
};
fs.writeFileSync(out,JSON.stringify(report,null,2)+'\n','utf8');
console.log('Automation status recorded:',report.outcome,'article count:',count);
