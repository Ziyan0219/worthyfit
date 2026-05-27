# WorthyFit

WorthyFit is a high-conviction job search agent.

It helps candidates and career programs discover worthy roles, evaluate company upside, understand role fit, and turn selected opportunities into tailored applications with minimal manual effort.

## Product Promise

Apply less. Apply better. Apply where it matters.

WorthyFit is not a bulk auto-apply tool. It is a judgment-first application workspace:

- Curate a daily feed of roles worth considering.
- Explain why each opportunity is worth deep effort, light effort, watching, or skipping.
- Generate role-specific application packages.
- Help candidates connect with relevant people at selected companies.
- Track the full application pipeline.

## Core Concepts

- `Career Asset Profile`: structured user profile built from resume, projects, experience, preferences, constraints, and proof points.
- `Worthy Feed`: daily role recommendations grouped by recommended effort level.
- `Opportunity Thesis`: evidence-based explanation of company upside, founder signal, role fit, risk, and application strategy.
- `Assisted Apply`: human-reviewed application package generation and optional form-fill support.
- `Connection Assist`: email and outreach support for selected companies.
- `Application Pipeline`: tracking from watchlist to application, follow-up, interview, offer, and retrospective.

## Initial Documentation

- [Product Definition](docs/product/worthyfit-product-definition.md)
- [v0 Prototype Spec](docs/product/worthyfit-v0-prototype.md)
- [Architecture and Agent Boundaries](docs/engineering/architecture-and-agent-boundaries.md)
- [Engineering Harness](docs/engineering/engineering-harness.md)
- [Roadmap and Release Plan](docs/engineering/roadmap-and-release.md)
- [Design Spec](docs/superpowers/specs/2026-05-27-worthyfit-design.md)

## Suggested Repository Shape

```text
apps/
  web/
  worker/
packages/
  ai/
  browser-agent/
  db/
  scoring/
  shared/
  workflows/
docs/
  engineering/
  product/
  superpowers/specs/
```

## MVP Direction

v0 should start with the Worthy Feed recommendation flow, not a blank resume editor.

The first demo should show:

1. A user profile created from resume, projects, and preferences.
2. A daily feed of recommended roles.
3. Lightweight scoring for each role.
4. A deep Opportunity Thesis for selected roles.
5. A generated application package.
6. Connection Assist draft emails for selected companies.
7. Application pipeline tracking.

