'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { google } = require('googleapis');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'content', 'analytics');
fs.mkdirSync(OUT, { recursive: true });

const keyJson = process.env.GOOGLE_SERVICE_ACCOUNT_JSON;
const siteUrl = process.env.GSC_SITE_URL || 'https://learnmind-ai.study/';
const propertyId = process.env.GA4_PROPERTY_ID;
const days = Math.max(7, Math.min(90, Number(process.env.ANALYTICS_DAYS || 28)));

function writeJson(name, data) {
  fs.writeFileSync(path.join(OUT, name), JSON.stringify(data, null, 2));
}
function mdTable(headers, rows) {
  return [ '| ' + headers.join(' | ') + ' |', '| ' + headers.map(()=> '---').join(' | ') + ' |',
    ...rows.map(row => '| ' + row.map(v => String(v ?? '').replace(/\|/g,'\\|')).join(' | ') + ' |')].join('\n');
}
async function main() {
  if (!keyJson) {
    const setup = { status: 'setup-required', generatedAt: new Date().toISOString(),
      message: 'Configure GOOGLE_SERVICE_ACCOUNT_JSON as a GitHub Actions secret, then grant the service account read access to Google Search Console and GA4.',
      expectedVariables: ['GOOGLE_SERVICE_ACCOUNT_JSON', 'GSC_SITE_URL (optional; defaults to https://learnmind-ai.study/)', 'GA4_PROPERTY_ID (required for GA4 reporting)', 'ANALYTICS_DAYS (optional; 7–90, defaults 28)'],
      privacy: 'Aggregated site/search metrics only. No user-level event exports or learner identifiers.' };
    writeJson('traffic-report.json', setup);
    fs.writeFileSync(path.join(OUT,'traffic-report.md'), '# LearnMind.AI Traffic Analytics\n\nStatus: Setup required\n\n'+setup.message+'\n\n'+setup.expectedVariables.map(x=>'- '+x).join('\n')+'\n\n'+setup.privacy+'\n');
    console.log(setup.message);
    return;
  }
  const credentials = JSON.parse(keyJson);
  const auth = new google.auth.GoogleAuth({ credentials, scopes: [
    'https://www.googleapis.com/auth/webmasters.readonly',
    'https://www.googleapis.com/auth/analytics.readonly'
  ]});
  const client = await auth.getClient();
  const searchconsole = google.searchconsole({ version:'v1', auth:client });
  const endDate = new Date(Date.now()-86400000).toISOString().slice(0,10);
  const startDate = new Date(Date.now()-(days-1)*86400000-86400000).toISOString().slice(0,10);
  const gsc = {};
  for (const dimension of ['query','country','page','device']) {
    try {
      const result = await searchconsole.searchanalytics.query({ siteUrl, requestBody:{
        startDate, endDate, dimensions:[dimension], rowLimit:1000, dataState:'final'
      }});
      gsc[dimension] = (result.data.rows || []).map(r => ({
        key: r.keys?.[0] || '', clicks: r.clicks || 0, impressions: r.impressions || 0,
        ctr: r.ctr || 0, position: r.position || 0
      }));
    } catch (error) {
      gsc[dimension] = [];
      gsc[dimension+'_error'] = String(error.message || error).slice(0, 700);
    }
  }
  let ga4 = { status: 'not-configured', rows: [] };
  if (propertyId) {
    try {
      const analyticsdata = google.analyticsdata({ version:'v1beta', auth:client });
      const result = await analyticsdata.properties.runReport({ property:'properties/'+propertyId, requestBody:{
        dateRanges:[{startDate: String(days)+'daysAgo', endDate:'yesterday'}],
        dimensions:[{name:'country'},{name:'landingPagePlusQueryString'}],
        metrics:[{name:'sessions'},{name:'totalUsers'},{name:'engagedSessions'},{name:'engagementRate'}],
        limit:1000
      }});
      ga4 = { status:'ok', rows:(result.data.rows || []).map(r=>({
        country:r.dimensionValues?.[0]?.value || '(not set)',
        landingPage:r.dimensionValues?.[1]?.value || '(not set)',
        sessions:Number(r.metricValues?.[0]?.value || 0),
        users:Number(r.metricValues?.[1]?.value || 0),
        engagedSessions:Number(r.metricValues?.[2]?.value || 0),
        engagementRate:Number(r.metricValues?.[3]?.value || 0)
      }))};
    } catch(error) { ga4 = {status:'error', message:String(error.message || error).slice(0, 1000), rows:[]}; }
  }
  const gscErrors = ['query','country','page','device'].filter(d => Boolean(gsc[d+'_error']));
  const reportStatus = gscErrors.length || ga4.status === 'error' ? 'partial' : (ga4.status === 'not-configured' ? 'setup-required' : 'ok');
  const totals = (gsc.query || []).reduce((a,r) => ({clicks:a.clicks+r.clicks, impressions:a.impressions+r.impressions}), {clicks:0,impressions:0});
  const report={status:reportStatus, generatedAt:new Date().toISOString(), period:{startDate,endDate,days}, siteUrl,
    summary:{searchClicks:totals.clicks,searchImpressions:totals.impressions,averageCtr:totals.impressions ? totals.clicks/totals.impressions : 0,ga4Sessions:(ga4.rows||[]).reduce((n,r)=>n+r.sessions,0),gscDimensionsWithErrors:gscErrors,gscErrorDetails:gscErrors.map(dimension=>({dimension,message:gsc[dimension+'_error']}))},
    searchConsole:gsc, analytics4:ga4, privacy:'Aggregated Search Console and GA4 reports only; no user-level identifiers or learner profiles.'};
  writeJson('traffic-report.json',report);
  const queryRows=(gsc.query||[]).slice(0,25).map(r=>[r.key,r.clicks,r.impressions,(r.ctr*100).toFixed(2)+'%',r.position.toFixed(1)]);
  const countryRows=(gsc.country||[]).slice(0,20).map(r=>[r.key,r.clicks,r.impressions,(r.ctr*100).toFixed(2)+'%',r.position.toFixed(1)]);
  const pageRows=(gsc.page||[]).slice(0,20).map(r=>[r.key,r.clicks,r.impressions,(r.ctr*100).toFixed(2)+'%',r.position.toFixed(1)]);
  const gaRows=(ga4.rows||[]).slice(0,25).map(r=>[r.country,r.landingPage,r.sessions,r.users,r.engagedSessions,(r.engagementRate*100).toFixed(2)+'%']);
  const markdown=['# LearnMind.AI SEO & Traffic Analytics','', 'Report status: '+report.status,'Generated: '+report.generatedAt,'Period: '+startDate+' to '+endDate,'','## Summary',mdTable(['Metric','Value'],[['Search clicks',totals.clicks],['Search impressions',totals.impressions],['Average CTR',(report.summary.averageCtr*100).toFixed(2)+'%'],['GA4 sessions',report.summary.ga4Sessions],['GA4 status',ga4.status]]),'','## Search queries',mdTable(['Query','Clicks','Impressions','CTR','Avg position'],queryRows),'','## Countries (Search Console)',mdTable(['Country','Clicks','Impressions','CTR','Avg position'],countryRows),'','## Landing pages',mdTable(['Page','Clicks','Impressions','CTR','Avg position'],pageRows),'','## GA4 country × landing page',mdTable(['Country','Landing page','Sessions','Users','Engaged sessions','Engagement rate'],gaRows),'','## Privacy',report.privacy,''].join('\n');
  fs.writeFileSync(path.join(OUT,'traffic-report.md'),markdown);
  console.log('Analytics report generated for '+startDate+' through '+endDate);
}
main().catch(error=>{console.error(error);process.exit(1);});
