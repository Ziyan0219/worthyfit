# Engineering Harness

This document defines how engineers should build WorthyFit.

## Operating Rules

1. Preserve user trust above feature speed.
2. Prefer evidence-backed outputs over confident guesses.
3. Use workflow for repeatable steps and agent judgment only where ambiguity requires it.
4. Keep every AI output structured, validated, and logged.
5. Never fabricate user experience, credentials, relationships, referrals, or company facts.
6. Human approval is required before any external submission in v0.

## Branching

- `main`: always deployable.
- `dev`: integration branch.
- `feature/<short-name>`: one feature or fix.
- `docs/<short-name>`: documentation-only changes.
- `experiment/<short-name>`: throwaway prototypes.

## Pull Request Requirements

Every PR must include:

- Problem.
- Solution.
- Screenshots or recordings for UI changes.
- Tests run.
- AI prompts or scoring rubrics changed.
- Risk assessment.
- Rollback plan.

Do not merge if:

- Structured output validation is missing.
- Prompt changes have no examples.
- Workflow steps are not idempotent.
- A high-risk action lacks audit logging.
- The change can fabricate user or company facts.

## Code Style

Suggested stack:

- TypeScript.
- Next.js for web.
- Postgres for core data.
- Queue or workflow engine for background processing.
- Zod or equivalent for runtime schema validation.
- Playwright for browser and UI verification.

Rules:

- No business-critical untyped JSON blobs without schema.
- No prompt output consumed without validation.
- No scoring code hidden only inside prompts.
- Keep scoring rubrics explicit and versioned.
- Keep provider-specific AI code behind a model router.
- Keep UI components accessible and keyboard usable.

## AI Output Standards

Every scoring or recommendation output must include:

- Final recommendation.
- Scores.
- Evidence.
- Confidence.
- Missing information.
- Risk flags.
- Model and prompt version.

Invalid outputs should fail closed:

- Do not show high-confidence recommendation.
- Ask for more evidence or mark as uncertain.
- Allow user to continue manually.

## Prompt and Rubric Versioning

Store prompts and rubrics with version identifiers.

Required for each change:

- Before and after examples.
- At least three positive examples.
- At least three negative or edge examples.
- Expected structured output.
- Cost estimate impact.

## Testing Strategy

### Unit Tests

Use for:

- Scoring formulas.
- Effort routing.
- Schema validation.
- Data normalization.

### Golden Example Tests

Use for:

- Founder quality scoring.
- Company future scoring.
- Role fit scoring.
- Opportunity Thesis generation.
- Outreach draft generation.

Golden examples should include expected reasoning boundaries, not only final scores.

### Workflow Tests

Use for:

- Idempotency.
- Retry behavior.
- Partial failure recovery.
- Cost logging.
- Audit log creation.

### UI Tests

Use for:

- Onboarding.
- Worthy Feed actions.
- Opportunity Thesis rendering.
- Apply Studio review.
- Pipeline updates.

### Safety Tests

Use for:

- No fabricated experience.
- No unsupported company claims.
- No auto-submit without approval.
- Sensitive data handling.

## Review Cadence

### After Each Feature

Run:

- Unit tests.
- Relevant golden tests.
- Workflow replay for changed workflows.
- UI smoke test if frontend changed.

### Weekly

Review:

- Recommendation quality.
- User feedback.
- Token cost.
- Failed workflows.
- Top hallucination or uncertainty cases.
- Application conversion metrics.

### Before Release

Check:

- Database migrations.
- Rollback path.
- Prompt versions.
- Cost controls.
- Audit log coverage.
- Privacy-sensitive changes.

## Documentation Requirements

Update docs when changing:

- Product behavior.
- Scoring rubric.
- Workflow steps.
- Agent responsibilities.
- Data model.
- External submission behavior.
- User-facing claims.

