# Roadmap and Release Plan

## v0: Recommendation Prototype

Goal:

Prove that WorthyFit can recommend worthy roles and explain effort levels.

Scope:

- Onboarding.
- Career Asset Profile.
- Daily Worthy Feed.
- Lightweight role scoring.
- Watch, Skip, Low-Cost Apply, Deep Apply actions.
- Basic pipeline.

Exit criteria:

- User can review 10-20 roles quickly.
- Each role has a clear reason and effort recommendation.
- User can save or reject roles.

## v0.1: Deep Opportunity Thesis

Goal:

Prove evidence-backed judgment.

Scope:

- Company Future Skill.
- Founder Quality Skill.
- Role fit.
- User differentiation.
- Risk and uncertainty.
- Deep thesis generated only for selected roles.

Exit criteria:

- User understands why a role is worthy or not.
- Scoring includes evidence and confidence.
- Unknown evidence is shown honestly.

## v0.2: Apply Studio

Goal:

Generate high-quality application packages.

Scope:

- Tailored resume bullets.
- Cover letter.
- Application question drafts.
- Review checklist.
- Export or copy actions.

Exit criteria:

- User can create a tailored package in under 5 minutes.
- Generated content does not fabricate experience.

## v0.3: Connection Assist

Goal:

Help users reach relevant people at selected companies.

Scope:

- Suggested contact target categories.
- Email draft.
- LinkedIn connection note.
- Follow-up sequence.
- Outreach status tracking.

Exit criteria:

- User can generate credible outreach in under 2 minutes.
- Outreach is grounded in user facts and company context.

## v0.4: Pipeline and Feedback Loop

Goal:

Replace spreadsheet tracking and improve recommendations through outcomes.

Scope:

- Pipeline stages.
- Follow-up reminders.
- Outcome tracking.
- Application package history.
- Recommendation feedback.

Exit criteria:

- User can track active applications without a spreadsheet.
- Outcomes can inform future recommendations.

## v1: Assisted Apply

Goal:

Reduce application friction without unsafe autonomous submission.

Scope:

- ATS detection.
- Form-field mapping.
- Dry-run preview.
- Human approval.
- Submission receipt capture.
- Limited support for selected ATS platforms.

Exit criteria:

- User can complete common application forms faster.
- No submission occurs without explicit approval.

## v1.5: Institution Dashboard

Goal:

Support universities, bootcamps, and career programs.

Scope:

- Student roster.
- Students x opportunities matrix.
- Cohort progress.
- Application quality review queue.
- Outcome analytics.

Exit criteria:

- Career program staff can monitor student progress and opportunity quality.

## Release Environments

### Local

Developer machine.

### Preview

Per-PR deployment for UI and workflow smoke tests.

### Staging

Production-like environment with test data.

### Production

Real user environment.

## Initial Deployment Recommendation

Use a managed web hosting platform and managed Postgres first.

Keep infrastructure simple until product behavior is validated:

- Web app.
- Worker.
- Postgres.
- Object storage for resumes and generated documents.
- Queue or workflow engine.
- Observability and error tracking.

