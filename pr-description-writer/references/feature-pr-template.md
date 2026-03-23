## Template: feature

Use this template when the branch mainly introduces new product or engineering functionality.

Goals:
- explain clearly what capability was added
- provide the business or user motivation
- summarize the implementation at a high level
- highlight technical decisions and review focus areas
- create a durable record of why the feature was built this way

Template:

# [Short PR title]

## Feature Overview
[Describe the new capability in clear human terms. Focus on the outcome, not just the files changed.]

[Optionally include related issue, ticket, or initiative only if known and real.]

## Why
[Explain why this feature was needed. Include user impact, business value, product motivation, or technical need.]

## Implementation Approach
[Summarize the implementation at a high level. Explain how the feature was added without narrating the diff line by line.]

### Key Technical Decisions
- [Decision 1 and why it was made]
- [Decision 2 and why it was made]
- [Tradeoff, constraint, or caveat if relevant]

## Changes
- [Backend or domain change]
- [Frontend or UX change]
- [API, integration, config, or data model change]
- [Validation, tests, or supporting infra change]

## Review Focus
- [Tricky logic or risky area]
- [Architectural decision or integration point to verify]
- [Specific place where reviewer feedback is most valuable]

## Testing
- [x] Main happy path verified
- [x] Relevant edge cases checked
- [x] Regression risk considered in related flows
- [x] Tests added or updated where appropriate

## Documentation Impact
[State one of the following:
- which existing docs were updated and why
- which new doc was added and why
- no documentation update required because the change does not add durable non-obvious knowledge]

## Risks and Rollout
[Include only if relevant: migration concerns, feature flags, deployment considerations, monitoring needs, rollback notes, or follow-up work.]

Writing guidance:
- start with the user or business outcome
- explain why the chosen implementation makes sense
- include technical decisions when they are important for future understanding
- avoid listing files without explaining their purpose
- do not invent metrics, ticket ids, screenshots, or rollout details
- if some information is unknown, omit it instead of guessing