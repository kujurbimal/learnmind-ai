# LearnMind AI autonomous education content — batch mode

## Batch publishing
- The scheduled workflow attempts up to 4 lessons per weekly run; manual workflow dispatch offers 1, 2, 4, or 6.
- Topics rotate through Mathematics, Science, English, and Computer Science, including Grades 6–8 and 9–10.
- Each lesson is generated and reviewed sequentially to limit burst API usage.
- The pipeline checks the existing feed for topic keys and title/topic overlap to avoid duplicates. New feed records persist a canonical topic key.
- Each lesson gets a distinct HTML page and a per-lesson quality report; the aggregate report is written to `content/lessons/quality-report.json`.
- Only lessons passing schema checks and the AI rubric threshold are added to the Student Portal feed. Failed/withheld lessons are reported in the aggregate report.
- The published feed remains `content/lessons/index.json`; existing student portal integration is retained.

## Required setup and costs
1. Repository secret `ANTHROPIC_API_KEY` must be configured in Settings → Secrets and variables → Actions.
2. AI API usage can incur charges. Batch sizes 4 or 6 cost more than a single lesson; choose 1 or 2 to control usage.
3. Workflow runs weekly Sunday 02:00 UTC (07:30 IST), and can also be started manually under Actions → Autonomous Education Content.

## Quality and review
Structural validation checks schema, text fields, objective counts, lesson section counts, and quiz option/answer consistency. An AI rubric independently evaluates factual/conceptual accuracy, grade fit, objectives, clarity, quiz correctness, and explanations. This is not a guaranteed fact-check. Educator review is recommended, especially before formal or high-stakes instruction.

## Rollout
Implemented on `feature/education-batch-generation` for review. Merge after reviewing workflow inputs and script changes. No secrets or API keys are committed.
