# WorthyFit v0 Prototype Spec

## v0 Goal

Build a prototype that proves WorthyFit can save time while improving application judgment.

The v0 experience starts with a recommendation flow, not a blank editor.

## v0 Magic Moment

The user opens WorthyFit and sees a Daily Worthy Feed:

- 10-20 recommended roles.
- Each role has a lightweight reason, score summary, risk note, and recommended effort.
- The user can choose `Skip`, `Watch`, `Low-Cost Apply`, or `Deep Apply`.
- For selected roles, WorthyFit generates a deeper Opportunity Thesis and application package.

## Key Screens

### 1. Onboarding

User provides:

- Resume file or text.
- Projects and portfolio links.
- Target roles.
- Location, visa, salary, remote, and timing constraints.
- Industries to include or avoid.
- Writing tone preference.

Output:

- Career Asset Profile.
- Missing profile questions.
- Initial target search profile.

### 2. Worthy Feed

Primary home screen.

Each card shows:

- Company.
- Role.
- Location and work mode.
- Salary if available.
- Effort recommendation.
- Company future summary.
- Role fit summary.
- Risk summary.
- Quick action buttons.

Actions:

- `Skip`: remove and record reason.
- `Watch`: track company or role.
- `Low-Cost Apply`: generate fast application package.
- `Deep Apply`: generate full Opportunity Thesis and high-effort package.

### 3. Opportunity Thesis

Deep view for selected roles.

Sections:

- Worthiness verdict.
- Company future score.
- Founder quality signal.
- Role fit.
- User differentiation angle.
- Risk and uncertainty.
- Recommended effort.
- Application strategy.
- Connection strategy.

The thesis must show evidence and confidence, not only scores.

### 4. Apply Studio

Workspace for application package generation.

Sections:

- Resume adaptation.
- Cover letter.
- Recruiter or hiring manager email.
- LinkedIn connection note.
- Application question answers.
- Review checklist.
- Submit or export action.

v0 should prioritize reviewable outputs over fully autonomous submission.

### 5. Connection Assist

For selected companies, WorthyFit helps users identify and contact relevant people.

v0 scope:

- Suggest contact targets by role type, such as recruiter, hiring manager, team lead, founder for early-stage startups, alumni, or mutual connections.
- Generate email subject lines.
- Generate short outreach emails.
- Generate LinkedIn connection notes.
- Generate follow-up sequence.
- Track outreach status in the pipeline.

Connection Assist must not fabricate relationships, credentials, referrals, or private information.

### 6. Application Pipeline

Kanban or table view:

- Watch.
- Preparing.
- Ready to apply.
- Applied.
- Follow-up.
- Interview.
- Offer.
- Closed.

Each opportunity stores:

- Current status.
- Last action.
- Next action.
- Source.
- Submitted documents.
- Outreach history.
- Notes.
- Outcome.

## Prototype Constraints

v0 should avoid fragile full browser automation.

Allowed:

- Generate tailored documents.
- Generate outreach.
- Export documents.
- Link user to application page.
- Store pipeline.
- Optionally support assisted form-fill for limited known ATS flows.

Deferred:

- Fully autonomous submission across arbitrary websites.
- Browser extension.
- Multi-user institution dashboard.
- Full employer-side product.

## Success Criteria

The prototype succeeds if a user can:

1. Build a usable profile in under 15 minutes.
2. Review a useful Worthy Feed in under 3 minutes.
3. Understand why a role is recommended.
4. Generate a role-specific application package in under 5 minutes.
5. Draft a credible connection email in under 2 minutes.
6. Track application status without a spreadsheet.

