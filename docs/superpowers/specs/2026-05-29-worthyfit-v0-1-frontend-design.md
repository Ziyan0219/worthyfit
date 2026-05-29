# WorthyFit v0.1 Frontend Design Spec

Date: 2026-05-29
Status: ready for user review
Scope: frontend/product design direction for v0.1, not implementation plan

## 1. Product Positioning

WorthyFit v0 proved the workflow spine: resume upload, profile assets, seeded roles, scoring, feed, opportunity details, connection assistance, and pipeline. The current UI is intentionally close to a harness: white page, black text, basic cards, inline styles, and minimal hierarchy. It validates data flow, but it does not yet feel like a product a serious job seeker would trust daily.

v0.1 should reposition the app as an **Application Command Center**: a calm, research-grade cockpit for deciding where to spend application effort. WorthyFit should not look like a generic job board. It should feel closer to a lightweight investment memo system for jobs: each role is evaluated through company future, founder quality, role fit, user differentiation, application leverage, risk, evidence, confidence, and recommended effort.

The UI promise:

- "Do fewer applications, but do the right ones better."
- "Know what is evidence, what is inferred, and what is still missing."
- "Move from discovery to thesis to connection to pipeline without losing context."

## 2. External References And Lessons

Sprout emphasizes speed: personalized applications, one-tap apply, mobile job search, and automatic tracking. Its strength is reducing manual job-search friction. WorthyFit should borrow the "time saved" promise, but not its high-volume apply posture. Source: https://www.usesprout.com/ and Google Play listing for Sprout.

Indeed emphasizes broad discovery and matching based on profile/preferences, plus resume upload and mobile access. WorthyFit should treat search and saved preferences as table stakes, not as the differentiator. Source: https://www.indeed.com/mobile.

LinkedIn Jobs emphasizes search, alerts, save/apply, and daily/weekly notification flows. WorthyFit should support alert-like cadence later, but avoid becoming another noisy feed. Source: https://www.linkedin.com/help/linkedin/answer/a511279/.

Wellfound is useful as a startup-job reference because users expect company context, startup category, remote filters, and startup-specific discovery. WorthyFit should go further by turning company context into explicit evidence-backed scoring. Source: https://wellfound.com/jobs.

Design implication: WorthyFit should combine Sprout's efficiency, LinkedIn/Indeed's job-discovery primitives, and Wellfound's company-context posture, but with a distinctive trust layer: transparent evidence and effort routing.

## 3. Design Direction

### 3.1 Aesthetic

Direction: **calm research cockpit**.

The app should feel:

- focused, not decorative
- warm, not sterile
- analytical, not spreadsheet-heavy
- optimistic, not gamified
- dense enough for repeated work, but not visually exhausting

Avoid:

- plain black/white harness styling
- purple AI gradients
- oversized marketing hero sections
- generic SaaS card walls
- consumer-swipe-only interfaces
- rounded pill overload

Use cards only for repeated objects: feed opportunities, evidence snippets, connection targets, and pipeline cards. Page sections should be full-width bands or structured panels, not nested cards inside cards.

### 3.2 Color System

Use a restrained multi-hue palette, not one-note monochrome.

- `canvas`: warm ivory, for the app background
- `surface`: quiet white, for repeated cards and panels
- `ink`: deep charcoal, primary text
- `muted`: slate-gray, secondary text and borders
- `worthy`: teal/green, positive confidence and recommended action
- `watch`: muted blue, uncertainty and tracking
- `risk`: amber, missing info and caution
- `skip`: clay/red-brown, dealbreakers and low-fit opportunities
- `evidence`: soft green/blue tint for cited evidence chips

The UI should look hopeful but serious. Warm ivory + charcoal + teal + amber gives a more human feel than pure grayscale while still supporting dense professional workflows.

### 3.3 Typography

Use typography to separate "research memo" from "generic dashboard."

Recommended direction:

- body: a highly readable UI sans-serif such as `Geist Sans` or `Aptos`
- display/numeric accents: a restrained serif or tabular numeric face for scores and memo headings
- all score numbers use tabular numerals
- no viewport-scaled font sizes
- no negative letter spacing

Hero-scale type should not appear inside cards. Feed cards and dashboards need compact, stable type.

## 4. Information Architecture

### 4.1 Global Layout

v0.1 should introduce a durable app shell:

- left sidebar: Feed, Pipeline, Profile, Admin
- top command bar: current profile, LLM mode badge, data freshness, daily action summary
- main work area: route-specific content
- optional right evidence drawer on feed/opportunity pages

The top command bar must show the current data mode:

- `Fixture Demo`
- `Rule-Based`
- `AI Generated`
- `External Data Missing`
- future v0.2+: `Live Research`

This solves the confusion discovered during v0 acceptance: users must know when high scores are demo fixtures rather than real research.

### 4.2 Core Routes

`/onboard`

- Make onboarding a guided intake flow.
- Step 1: upload resume
- Step 2: parsing progress with visible job states
- Step 3: extracted assets review
- Step 4: confirm evidence assets
- Step 5: enter feed

`/feed`

- Convert from grouped plain lists into a cockpit view.
- Left/main: opportunity lanes by effort recommendation.
- Right: selected opportunity preview with score breakdown and evidence.
- Top: daily summary: "3 watch, 0 deep apply, 2 skip, 5 total scored."

`/opportunities/[id]`

- Present as a research memo.
- Header: company, role, effort recommendation, final score, confidence.
- Main sections: Why Worthy, Why Not Yet, Risks, Missing Info, Next Action.
- Right rail: six scoring sections with evidence and provenance.

`/opportunities/[id]/connect`

- Present as a relationship workspace, not a blank tool.
- Target list: founder, unverified hiring-manager role contact, recruiter/email if available.
- Each target shows: relevance reason, evidence source, confidence, missing data.
- Draft area: email and LinkedIn note, copy only.
- No send button in v0.1.

`/pipeline`

- Make it a real application board.
- Columns: watching, low-cost apply, deep apply, applied, interview, offer, rejected.
- Each card preserves score, role/company, last action, and next suggested action.

`/admin`

- Keep utilitarian. It is not part of the polished user flow.
- Improve readability only enough for debugging.

## 5. Feed Redesign

### 5.1 Feed Lanes

The feed should have four visible lanes:

- Deep Apply
- Low-Cost Apply
- Watch
- Skip

Each lane should have a header summary:

- count
- average score
- top missing info theme
- primary action

Empty lanes should explain why they are empty. Example: "No deep apply yet because company evidence is fixture/demo or missing."

### 5.2 Opportunity Card

Each opportunity card should include:

- company name
- role title
- company stage/sector if known
- final score
- effort badge
- confidence indicator
- one-line reason
- top evidence snippet
- top risk or missing-info chip
- provenance badge: fixture / rule / AI / external missing
- primary actions: Open, Connect, Watch/Skip
- disabled Apply Studio badge: "v0.2"

The card should be dense but clean. It should not grow or shift when badges appear. Use fixed badge areas and stable score dimensions.

### 5.3 Evidence Preview

When a card is selected, the right evidence drawer should show:

- Xinrong sum and 5 dimensions
- Huawei founder sum and 5 dimensions
- role-fit skill coverage
- user proof points used
- risk flags
- missing info
- data mode

This panel is critical: it makes the feed trustworthy and teaches the user how to calibrate the agent.

## 6. Scoring Visualization

### 6.1 Final Score

Use a compact score tile:

- large number
- small confidence ring or bar
- label: "final score"
- tooltip/explainer: weighted formula

Avoid implying false precision. Show `47` rather than `46.95` in card surfaces; show exact components in detail view.

### 6.2 Xinrong Company Future

Show:

- market
- team
- business model
- technical advancement
- cash flow
- sum gate

Each dimension should display:

- 1-3 score
- evidence
- confidence
- missing info
- provenance

Full 15/15 must be visually rare. If data mode is fixture, display "Fixture score for demo only." If a future live mode produces 15/15, require an explicit "exceptional evidence" affordance.

### 6.3 Huawei Founder Quality

Show:

- initiative
- conceptual thinking
- influence
- achievement orientation
- resilience

Each dimension should display 1-3 plus evidence. A full 15/15 should trigger a UI caution: "Full founder score requires unusually strong evidence." This is not a penalty, but it prevents blind trust in perfect scores.

### 6.4 Role Fit

Split role fit into two subparts:

- rule-based skill coverage
- semantic fit

Skill coverage is real in v0.1. Semantic fit may be fixture or live AI depending on mode. The UI must label this clearly.

### 6.5 User Differentiation

Show as a proof-point match section:

- proof points used
- overlapping tags
- role signal tokens
- what would improve differentiation

### 6.6 Application Leverage

Show as a leverage checklist:

- referral available
- warm intro
- portfolio match
- public presence match
- connection target found

In v0.1 most entries may be false. That is acceptable if the UI is honest.

### 6.7 Risk Penalty

Show risk as a subtractive section:

- location mismatch
- visa mismatch
- seniority mismatch
- company instability
- external-data missing

Risk should use amber/red accents, but avoid alarmist copy.

## 7. Connect Redesign

The current Connect page feels empty because v0 has no external people search. v0.1 should make that explicit and still useful.

Connect target card fields:

- target name or role contact label
- type: founder, hiring manager, recruiter, company contact
- source: seed, JD email, external missing, user-added
- relevance reason
- confidence
- missing info
- action: draft note

Draft message panel:

- subject line
- email body
- LinkedIn note
- cited user proof points
- cited company/role evidence
- copy buttons
- no send button

If no real contact exists, show a structured fallback:

"No verified contact yet. Suggested path: founder profile, company careers email, recruiter search. Add a contact manually."

This makes the feature feel honest rather than broken.

## 8. Apply Studio Position

Apply Studio remains disabled in v0.1 unless a narrower slice is approved.

Recommended v0.1 treatment:

- visible disabled entry
- explain "Coming in v0.2"
- show planned package pieces: resume delta, cover note, company thesis, risk checklist
- do not include "send" or "apply" actions

Reason: applying carries high user risk. The UI should build trust first through recommendations, evidence, and connection drafts.

## 9. Data Provenance And Trust Labels

Every AI-influenced or demo-derived display must show provenance.

Required provenance labels:

- `Rule`: deterministic local calculation
- `AI`: LLM output
- `Fixture`: demo/test fixture
- `Seed`: local seed corpus
- `Missing`: unavailable external data
- `User`: user-confirmed profile asset

Required metadata in detail views:

- model/provider if AI
- prompt version
- cost if available
- confidence
- missing info
- source table if demo/seed

The top app shell should always show current mode: "Fixture Demo Mode" until live providers and external ingestion are enabled.

## 10. Component System

Create reusable components:

- `AppShell`
- `SidebarNav`
- `TopCommandBar`
- `ModeBadge`
- `EffortBadge`
- `ScoreTile`
- `ConfidenceMeter`
- `EvidenceChip`
- `MissingInfoChip`
- `RiskChip`
- `ProvenanceBadge`
- `OpportunityCard`
- `EvidenceDrawer`
- `ScoreBreakdown`
- `ConnectionTargetCard`
- `DraftMessagePanel`
- `PipelineCard`
- `EmptyState`
- `JobProgressPanel`

Each component should be stable in size, accessible, and testable. Avoid inline styles for production UI. Move visual tokens into CSS variables or a small design-system CSS file.

## 11. Interaction Model

Feed:

- clicking a card selects it and opens/updates evidence drawer
- "Open" navigates to full opportunity memo
- "Connect" navigates to connection workspace
- "Watch" and "Skip" update decision state without losing position

Opportunity detail:

- scoring sections can expand/collapse
- missing info is actionable
- evidence snippets can be traced to source/provenance

Connect:

- target selection updates draft panel
- copy actions are explicit
- no hidden sending

Pipeline:

- drag/drop or explicit stage menu
- every transition logs a pipeline event

## 12. Accessibility And Responsiveness

Desktop is primary for v0.1 because research and application work are information dense. Mobile should be usable, not fully optimized for swipe-first behavior yet.

Responsive rules:

- desktop: sidebar + main + evidence rail
- tablet: sidebar collapses, evidence rail becomes drawer
- mobile: single-column feed, sticky top summary, evidence as bottom sheet

Accessibility:

- buttons must have visible focus states
- color cannot be the only signal
- score and confidence labels must be textual
- copy buttons need clear labels
- disabled Apply Studio must explain why via accessible text

## 13. Implementation Phases

Phase A: Design System Foundation

- app shell
- design tokens
- base components
- provenance badges
- score/evidence primitives

Phase B: Feed Cockpit

- lane layout
- opportunity cards
- evidence drawer
- empty states
- fixture mode banner

Phase C: Opportunity Memo

- research memo layout
- six-section score breakdown
- missing info and provenance

Phase D: Connect Workspace

- connection target cards
- draft panel
- fallback state for missing contacts

Phase E: Pipeline Polish

- denser board
- action history preview
- score/effort chips on cards

## 14. Acceptance Criteria

The v0.1 frontend is acceptable when:

- the app no longer looks like plain harness UI
- `/feed` communicates daily action priorities within 5 seconds
- every score shows enough provenance for the user to know whether it is real, fixture, rule, or AI
- full Xinrong/Huawei scores are visually flagged as exceptional/demo when appropriate
- Connect never feels empty; missing external data has an honest fallback state
- Apply Studio remains safely disabled with a clear future shape
- desktop layout feels like a command center
- mobile layout remains readable
- Playwright verifies feed, opportunity, connect, and pipeline happy paths

## 15. Non-Goals For v0.1

- real auto-apply
- real email sending
- external LinkedIn scraping
- browser-agent application submission
- full mobile swipe experience
- live company/founder research unless separately scoped

## 16. Open Product Decision

The main unresolved product decision is whether v0.1 should include a narrow "live research" slice for one company at a time, or stay fixture/seed-only and focus entirely on interface trust. My recommendation is to keep v0.1 frontend-first, then do live research as v0.2 or a separate plan. The UI trust layer should be built before adding more powerful external data.
