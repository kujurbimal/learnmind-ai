# LearnMind.AI Global SEO & Traffic Analytics Setup

The scheduled workflow produces aggregated Search Console and GA4 reports. It intentionally avoids user-level exports and learner profiles.

## 1. Create a Google Cloud service account
1. In Google Cloud Console, select/create a project.
2. Enable **Google Search Console API** and **Google Analytics Data API**.
3. Create a service account and download its JSON key. Keep the key private.

## 2. Grant read-only property access
- Search Console: add the service-account email as a user with restricted/read-only access to the verified property for `https://learnmind-ai.study/`.
- GA4: in Admin → Property access management, add the service-account email with Viewer role.
- Find the GA4 numeric property ID in Admin → Property details.

## 3. Configure GitHub repository
Repository → Settings → Secrets and variables → Actions:
- **Secret** `GOOGLE_SERVICE_ACCOUNT_JSON`: paste the entire service account JSON key contents.
- **Variable** `GSC_SITE_URL`: `https://learnmind-ai.study/` (optional if default is appropriate).
- **Variable** `GA4_PROPERTY_ID`: your numeric GA4 property ID.

Never commit the JSON key or paste it into source files.

## 4. Run and review
Actions → **LearnMind AI Global SEO Traffic Analytics** → Run workflow.
The report is written to:
- `content/analytics/traffic-report.md`
- `content/analytics/traffic-report.json`

The workflow also runs daily at 06:00 UTC (11:30 IST). Data is reported over a rolling 28-day window ending yesterday. Search Console may have reporting latency.

## Notes
- If the secret is not set, the script creates a setup-required report, not fabricated metrics.
- The workflow commits generated report artifacts to `main`; repository write permissions must permit this.
- Search Console data is aggregated by query, country, page, and device. GA4 data is aggregated by country and landing page.
- Do not add learner identifiers, email addresses, student-level analytics, or individual activity data to marketing reports.
