# LearnMind AI autonomous education content

This feature branch adds a scheduled, structured AI lesson publishing pipeline.

## What it does
- Generates one original lesson per scheduled run across Mathematics, Science, English, and Computer Science for Grades 6–10.
- Produces learning objectives, lesson sections, and a five-question practice quiz.
- Runs structural checks on the generated JSON before writing any published lesson files.
- Publishes lesson HTML pages and a machine-readable feed at `content/lessons/index.json`.
- Student Portal merges the static lesson feed with existing Firebase materials; the Firebase Admin upload process remains unchanged.
- The workflow runs weekly (Sunday 02:00 UTC / 07:30 IST) and can be started manually from GitHub Actions.

## Required setup
1. In the repository, open **Settings → Secrets and variables → Actions**.
2. Add a repository secret named **ANTHROPIC_API_KEY** containing your Anthropic API key.
3. Open **Actions → Autonomous Education Content → Run workflow** to test.
4. Confirm the action completed successfully, then view the Student Portal and verify that the new lesson appears.

The API key is never written into generated files or displayed in the workflow logs. AI API usage may incur charges; this is not a zero-cost model. The workflow is configured to fail without the secret.

## QA scope and review
Automated checks verify the content schema, field lengths, quiz option structure, and answer consistency (the correct answer must match one of the options). These checks are structural, not a complete fact-check or pedagogical review. The generated lesson carries an explicit AI-generated disclosure and advises verification. Educator review remains recommended before relying on the content for formal instruction.

## Rollout
Changes are on the `feature/autonomous-education-content` branch so you can inspect and test them before merging to `main`. This is a first increment: it automates lesson generation and Student Portal feed integration, not Firebase student/account operations or automated upload of videos/PDFs.
