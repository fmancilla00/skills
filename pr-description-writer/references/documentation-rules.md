# Documentation Rules

## Purpose

Use these rules to decide whether a branch should update existing documentation under `docs/` and how that documentation should be written.

The goal is to preserve durable, high-signal knowledge that is not obvious from reading the code or diff alone.

## Core principle

Documentation should explain things that future developers, reviewers, or maintainers are unlikely to understand from code alone.

Good documentation captures:
- why something exists
- why it was implemented this way
- important constraints
- business or domain rules
- architectural intent
- tricky behavior
- operational caveats

Do not use documentation to restate the diff.

## Always inspect

Before deciding, inspect:
- existing docs under `docs/`
- related architecture, domain, integration, onboarding, operational, or troubleshooting docs
- whether the change belongs naturally in an existing document

Exclude:
- `docs/previous-work/`

Prefer updating an existing document over creating a new one.

## Update docs when the branch introduces or changes

Update documentation when the implementation adds, changes, or clarifies any of the following:

- architecture decisions
- system boundaries or responsibilities
- important technical tradeoffs
- business rules
- domain invariants
- ordering constraints
- failure modes
- fallback behavior
- third-party integration assumptions
- migration behavior
- rollout caveats
- operational procedures
- security-sensitive behavior
- compliance-sensitive behavior
- tricky logic that is easy to misunderstand later
- non-obvious reasoning behind an implementation choice

## Do not update docs for

Do not add or update docs for changes that are already self-explanatory from code and have little long-term explanatory value, such as:

- trivial refactors
- file moves
- renames
- formatting-only changes
- obvious UI tweaks
- simple wiring changes
- boilerplate additions
- repetitive summaries of what the diff already shows
- temporary implementation noise with no lasting value

## Decision test

Before updating docs, ask:

1. Would a future developer likely miss or misunderstand this by reading only the code?
2. Is the why important, not just the what?
3. Does this affect architecture, business behavior, reliability, operations, or integration understanding?
4. Will this still be useful in a few months?

If most answers are yes, documentation is likely warranted.

## Preferred order of action

When documentation is needed:

1. Update the most relevant existing document
2. If no suitable document exists, create a new one in the most appropriate place
3. Keep the update concise, durable, and specific

Do not create a new doc when the knowledge clearly belongs inside an existing one.

## What good documentation should contain

Good documentation should:
- explain intent
- explain why a decision was made
- describe constraints and caveats
- clarify behavior that is not obvious
- help future maintainers make correct changes
- remain useful over time

Good examples of useful documentation:
- why a workflow must happen in a specific order
- why a service boundary exists
- why a business rule is enforced in a certain place
- why an external integration is handled defensively
- why a migration is safe or constrained
- what assumptions must remain true for the implementation to work correctly

## What to avoid in documentation

Avoid:
- line-by-line explanations of the implementation
- raw diff summaries
- file-by-file change logs
- overly detailed prose with no durable insight
- obvious statements that add no future value
- documenting every minor change just because a branch touched docs-related files

## Writing style

When updating docs:
- match the language and tone already used by the repository
- prefer clarity over completeness theater
- keep the focus on durable knowledge
- explain the reasoning, not just the mechanics
- be concise
- avoid fluff

## PR requirement

Every generated PR description must include a `Documentation Impact` section that states one of the following:

- which docs were updated and why
- which new doc was added and why
- no documentation update required, with a brief reason

## Examples

### Good reason to update docs
- A feature introduces a new business rule that changes checkout eligibility
- A refactor introduces a new architectural boundary that future work should follow
- A dependency upgrade requires a new runtime assumption or deployment caveat
- An integration now relies on a specific retry or fallback strategy
- A migration has constraints that must be preserved in future changes

### Bad reason to update docs
- A component was renamed
- A helper was extracted with no conceptual change
- A service method was moved to another file
- A minor UI layout was adjusted
- A test was added for already obvious behavior