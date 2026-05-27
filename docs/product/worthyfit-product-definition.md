# WorthyFit Product Definition

## One-Line Definition

WorthyFit is a high-conviction job search agent that curates worthy roles, explains why they matter, and turns approved opportunities into tailored applications with minimal user effort.

## Target Users

### Primary v0 Users

1. Individual candidates who want fewer, higher-quality applications.
2. Career programs, universities, and bootcamps that need to help students apply more strategically.

The individual product should be built first. The institutional product should reuse the same underlying data model and agent pipeline, then add cohort-level views later.

## Product Philosophy

Most job search products optimize for application volume. WorthyFit optimizes for conviction and fit.

The product should help the user answer:

> Is this opportunity worth my best application, and if so, how do I win?

This creates a different behavior pattern from bulk auto-apply tools:

- Less time spent browsing low-quality roles.
- More clarity about which roles deserve deep effort.
- More consistent application quality.
- More structured follow-up and learning.

## Core Product Objects

### Career Asset Profile

The user is not represented as a single resume. WorthyFit stores a structured profile:

- Resume content.
- Projects and portfolio proof.
- Skills and tools.
- Industry and role preferences.
- Location, visa, salary, remote, and timing constraints.
- Strong evidence points.
- Weaknesses and risk areas.
- Preferred writing tone and application style.

### Company Profile

The company is a scored and evidence-backed object:

- Market category.
- Business model.
- Technical advantage.
- Cash-flow signal.
- Founder and leadership signal.
- Funding and growth signal where available.
- Risk flags and missing evidence.

### Role Profile

The job is not just a job description:

- Requirements.
- Hidden intent behind the JD.
- Seniority and scope.
- Competitive difficulty.
- Compatibility with user constraints.
- Differentiation opportunities.
- Application channel and ATS metadata.

### Opportunity Thesis

The Opportunity Thesis is the central product artifact.

It explains:

- Why this opportunity is or is not worthy.
- What the company upside looks like.
- What founder or team signals matter.
- Where the role matches the user.
- Where the user is differentiated.
- What risks exist.
- Which effort level is recommended.
- What application strategy should be used.

### Application Package

For selected roles, WorthyFit generates:

- Tailored resume version or bullet suggestions.
- Cover letter.
- Recruiter or hiring manager email.
- LinkedIn connection note.
- Short answers for common application questions.
- Optional proof strategy, such as portfolio link or micro-project idea.

### Application Pipeline

Every selected opportunity moves through:

- Recommended.
- Watched.
- Thesis generated.
- Application package ready.
- Submitted.
- Follow-up needed.
- Interviewing.
- Offer.
- Closed.
- Retrospective.

## Scoring Philosophy

WorthyFit uses scoring as a strategy router, not a hard reject machine.

Every recommendation maps to an effort level:

- `Deep Apply`: worthy of high-effort application.
- `Low-Cost Apply`: worth applying with limited manual effort.
- `Watch`: worth monitoring until timing or evidence improves.
- `Skip`: not recommended for now.

Scores must be evidence-first. If evidence is missing, the product should show uncertainty instead of false confidence.

## Founder Quality Skill

Founder quality uses the Huawei commercial talent five-trait scoring model, strictly preserved:

1. Initiative.
2. Conceptual thinking.
3. Influence.
4. Achievement orientation.
5. Resilience.

Each trait receives:

- Score: 1, 2, or 3.
- Evidence.
- Confidence.
- Missing information.
- Reason higher score was not given.

## Company Future Skill

Company future uses the Xinrong five-dimension scoring model:

1. Market: 1 = 10B-level, 2 = 100B-level, 3 = 1T-level.
2. Team: 1 = strong founder, 2 = strong partner team, 3 = complete strong new-generation team.
3. Business model: 1 = project/service, 2 = brand premium, 3 = standard platform.
4. Technical advancement: 1 = regional leader, 2 = US leader, 3 = international leader.
5. Cash flow: 1 = stable cash flow without profit, 2 = profitable main business, 3 = compounding main business.

Interpretation:

- Below 9: low priority or future watch.
- 9-11: watch.
- 12 or above: priority target.

WorthyFit should combine this score with role fit, user differentiation, application leverage, and risk penalties.

## Differentiation

WorthyFit should not compete only on auto-apply speed.

The defensible difference is:

- Better opportunity judgment.
- Evidence-backed scoring.
- Recommended effort level.
- Application strategy tailored to user proof.
- Connection support for selected companies.
- Feedback loop from application outcomes back into recommendations.

