# LearnMind AI — Autonomous SEO Article Pipeline

## What it does
- Runs weekly (Sunday 03:00 UTC) or on manual dispatch.
- Uses the Anthropic API with the repository Actions secret `ANTHROPIC_API_KEY`.
- Generates one original educational article per run, validates its required structure, and renders a static HTML page.
- Maintains `articles/index.json`, `articles/index.html`, and `articles/sitemap.xml`.
- Emits SEO title/description, canonical and Open Graph metadata, and Article/FAQ JSON-LD.
- Writes a public, non-sensitive run summary to `content/automation-status.json` and displays it at `tools/automation-monitor.html`.

## Test manually
1. Open GitHub → Actions → **Autonomous SEO Articles**.
2. Click **Run workflow** on `main`.
3. Review the run log. A green run indicates generation and publishing step completed.
4. Wait for GitHub Pages deployment, then visit `https://learnmind-ai.study/articles/`.
5. Visit `https://learnmind-ai.study/tools/automation-monitor.html` to see the summary.

## Cost and review
The infrastructure uses GitHub Pages and GitHub Actions, but Anthropic API usage is billable and depends on the account/model/token usage. Keep the schedule weekly and check API spend. Structural checks cannot guarantee factual accuracy, curriculum alignment, or originality; periodic educator review is recommended. No fabricated citations or claims are instructed, but generated output still needs review.

## Privacy
The monitor page is public and contains workflow metadata only. Never include API keys, student data, private logs, or credentials in the status JSON or public pages.
