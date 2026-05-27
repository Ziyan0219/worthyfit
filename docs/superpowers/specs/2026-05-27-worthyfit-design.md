# WorthyFit Design Spec

Date: 2026-05-27

## Summary

WorthyFit is a high-conviction job search agent for individual candidates and, later, career programs.

It helps users save time by curating a Daily Worthy Feed of roles, explaining why each role deserves a specific effort level, generating tailored application packages, supporting email and LinkedIn connection outreach, and tracking the full application pipeline.

## Product Decision

The v0 product should start with the recommendation flow.

The core user experience is:

```text
Onboard -> Daily Worthy Feed -> Select role -> Opportunity Thesis -> Apply Studio -> Connection Assist -> Pipeline
```

This keeps the product differentiated from pure auto-apply tools. WorthyFit uses automation to save time, but it first decides what is worthy of time.

## Product Modules

### Career Asset Profile

Builds a structured profile from user resume, projects, preferences, constraints, and proof points.

### Daily Worthy Feed

Provides 10-20 recommended roles with lightweight scoring and recommended effort:

- Deep Apply.
- Low-Cost Apply.
- Watch.
- Skip.

### Opportunity Thesis

Provides deep, evidence-backed judgment for selected roles:

- Company Future Score.
- Founder Quality Signal.
- Role Fit.
- User Differentiation.
- Risk.
- Recommended Effort.
- Application Strategy.
- Connection Strategy.

### Apply Studio

Generates:

- Tailored resume version or bullet improvements.
- Cover letter.
- Application question drafts.
- Review checklist.

### Connection Assist

Helps users contact relevant people at selected companies:

- Recruiter email.
- Hiring manager email.
- Founder or team-lead email for early-stage companies where appropriate.
- LinkedIn connection note.
- Follow-up message.

### Pipeline Tracker

Tracks status, actions, documents, outreach, interviews, outcomes, and retrospective notes.

## Scoring

WorthyFit scoring is a strategy router, not a hard filter.

The system combines:

- Company Future Score.
- Founder Quality Signal.
- Role Fit.
- User Differentiation.
- Application Leverage.
- Risk Penalty.

The system returns an effort recommendation instead of only a numeric score.

All high-impact scores require:

- Evidence.
- Confidence.
- Missing information.
- Reason for not assigning a higher score.

## Founder Quality Rubric

Use the Huawei commercial talent five-trait scoring model:

1. Initiative.
2. Conceptual thinking.
3. Influence.
4. Achievement orientation.
5. Resilience.

Each trait is scored from 1 to 3.

## Company Future Rubric

Use the Xinrong five-dimension scoring model:

1. Market.
2. Team.
3. Business model.
4. Technical advancement.
5. Cash flow.

Interpretation:

- Below 9: low priority or future watch.
- 9-11: watch.
- 12 or above: priority target.

## Architecture

Recommended repository shape:

```text
apps/web
apps/worker
packages/ai
packages/db
packages/scoring
packages/workflows
packages/browser-agent
packages/shared
```

## Workflow and Agent Boundary

Use workflow for:

- Resume parsing.
- Role ingestion.
- Company and founder context collection.
- Batch scoring.
- Worthy Feed generation.
- Application package generation.
- Outreach draft generation.
- Reminders.
- Retry and logging.

Use agent judgment for:

- JD intent interpretation.
- User-role semantic matching.
- Company and founder evidence synthesis.
- Application strategy.
- Outreach angle.
- Ambiguous field mapping.

## Cost Strategy

Use a model router.

Low-cost models such as GLM should handle high-volume tasks:

- Parsing.
- Summarization.
- Tagging.
- Initial scoring.
- First draft generation.

Stronger models should be reserved for:

- Deep Opportunity Thesis.
- Sparse-evidence judgment.
- Final strategy review.
- High-risk assisted apply exceptions.

## Safety

WorthyFit must fail closed in high-risk cases.

Rules:

- Do not fabricate user experience.
- Do not fabricate referrals or relationships.
- Do not submit applications without explicit approval in v0.
- Show uncertainty when evidence is missing.
- Keep audit logs for generated claims and external actions.

## Prototype Success Metrics

User-level:

- Time to profile creation.
- Time to review feed.
- Roles saved per feed.
- Deep thesis conversion.
- Application package generation time.
- Outreach draft usage.
- Application status tracking usage.

Quality-level:

- User accepts recommendation reason.
- User edits generated documents minimally.
- No fabricated experience incidents.
- Scoring uncertainty shown correctly.

Engineering-level:

- Workflow success rate.
- Cost per feed.
- Cost per deep thesis.
- Cost per application package.
- Failed structured outputs.
- Replayable workflow failures.

## References

- Sprout job-search UX inspiration: https://www.usesprout.com/
- Sprout AI job application feature: https://www.usesprout.com/features/ai-job-application
- GLM API and multimodal/file-understanding reference: https://docs.bigmodel.cn/cn/guide/models/vlm/glm-5v-turbo

