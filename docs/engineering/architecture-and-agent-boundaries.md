# Architecture and Agent Boundaries

## Architecture Principle

Workflow owns reliability. Agent owns judgment.

Use deterministic workflow steps wherever the task is repeatable, auditable, and easy to validate. Use agents only where the input is ambiguous, incomplete, or semantically complex.

## Proposed Modules

### apps/web

Frontend application.

Responsibilities:

- Onboarding.
- Worthy Feed.
- Opportunity Thesis.
- Apply Studio.
- Connection Assist.
- Pipeline Tracker.
- Admin and debug views for internal review.

### apps/worker

Background worker process.

Responsibilities:

- Ingestion jobs.
- Profile parsing jobs.
- Scoring jobs.
- Recommendation generation.
- Application package generation.
- Email draft generation.
- Pipeline reminders.

### packages/db

Database schema, migrations, and typed data access.

Core tables:

- users.
- career_profiles.
- profile_assets.
- companies.
- founders.
- roles.
- opportunities.
- opportunity_scores.
- theses.
- application_packages.
- connection_targets.
- outreach_messages.
- pipeline_events.
- audit_logs.

### packages/ai

Model routing and structured generation.

Responsibilities:

- Provider abstraction.
- GLM integration.
- Strong-model fallback integration.
- JSON schema validation.
- Prompt versioning.
- Cost tracking.
- Retry and fallback policy.

### packages/scoring

Scoring logic and rubrics.

Responsibilities:

- Founder Quality Skill.
- Company Future Skill.
- Role Fit.
- User Differentiation.
- Application Leverage.
- Risk Penalty.
- Effort recommendation.
- Golden example tests.

### packages/workflows

Workflow definitions.

Responsibilities:

- Resume ingestion workflow.
- Role ingestion workflow.
- Company intelligence workflow.
- Worthy Feed generation workflow.
- Deep thesis workflow.
- Application package workflow.
- Connection assist workflow.
- Pipeline reminder workflow.

### packages/browser-agent

Deferred module for assisted application automation.

v0 should keep this behind an interface and avoid making it core to product reliability.

Responsibilities:

- ATS detection.
- Field mapping.
- Dry-run preview.
- Form-fill.
- Submission receipt capture.
- Error escalation.

### packages/shared

Shared types, schemas, constants, and utility code.

## Workflow Tasks

Use workflow for:

- Parsing resumes and projects.
- Ingesting roles.
- Fetching company context.
- Fetching founder context.
- Running batch scoring.
- Generating daily recommendations.
- Generating application packages.
- Generating outreach drafts.
- Scheduling reminders.
- Retrying failures.
- Recording audit logs.

Workflow requirements:

- Idempotent steps.
- Retry policy.
- Step-level status.
- Human-readable logs.
- Cost accounting per step.
- Replay support for debugging.

## Agent Tasks

Use agent judgment for:

- JD intent interpretation.
- User-role semantic matching.
- Founder signal interpretation.
- Company future evidence synthesis.
- Application strategy selection.
- Outreach angle selection.
- Ambiguous form field interpretation.
- Error triage during assisted apply.

Agent requirements:

- Structured output.
- Evidence fields.
- Confidence fields.
- Unknown allowed.
- No unsupported claims.
- Prompt version logged.
- Model version logged.

## Model Router

Use cheap models first for high-volume tasks.

Suggested low-cost model use:

- JD parsing.
- Resume parsing.
- Role summaries.
- Tagging.
- Initial role fit estimate.
- First draft cover letters.
- First draft outreach emails.

Suggested strong-model use:

- Deep Opportunity Thesis.
- Founder quality scoring.
- Company future scoring with sparse evidence.
- Final application strategy.
- High-stakes application package review.
- Browser automation exception handling.

## Cost Controls

- Cache company profiles.
- Cache founder profiles.
- Generate deep thesis only after user interest.
- Batch daily feed scoring.
- Store normalized role requirements.
- Reuse Career Asset Profile across applications.
- Track token cost per user, company, role, and workflow.
- Use schema-constrained outputs to reduce regeneration.

## Error Cost Levels

### Low Cost

Examples:

- Bad tag.
- Weak summary.
- Duplicate role.

Handling:

- Auto-retry.
- User feedback.
- Silent correction where safe.

### Medium Cost

Examples:

- Wrong effort recommendation.
- Missing a good role.
- Weak application package.

Handling:

- Feedback capture.
- Prompt evaluation.
- Human review option.
- Golden test update.

### High Cost

Examples:

- Fabricated user experience.
- Wrong personal data submitted.
- Private information leaked.
- Application submitted to wrong company.

Handling:

- Human approval before submission.
- Sensitive field lock.
- Dry-run preview.
- Audit log.
- No fabrication policy.
- Submission receipt capture.

## Key Bottlenecks

1. Data quality for company and founder scoring.
2. Job listing freshness and duplicate detection.
3. User trust in scores.
4. Application automation reliability.
5. Cost growth from deep reasoning.
6. Legal and platform risk from scraping and auto-submission.

## Design Response to Bottlenecks

- Evidence-backed scoring.
- Confidence and missing-evidence display.
- Human-reviewed application package in v0.
- Deep thesis only on selected roles.
- Limited ATS automation after prototype validation.
- Clear audit trail for every generated claim and submission action.

