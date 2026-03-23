## Template: bug-fix

Use this template when the branch mainly fixes broken behavior, regressions, incorrect validations, integration failures, or logic bugs affecting expected system behavior.

Goals:
- explain what was broken and how it manifested
- provide enough context for reviewers to verify the fix addresses the real issue
- summarize the root cause when it can be inferred with confidence
- describe the fix in human terms, not just code changes
- leave a durable record of the bug, its cause, and why this solution was chosen

Template:

# [Short PR title]

## Problem
[Describe the broken behavior clearly from the user, business, or system perspective. Explain what was failing and under what conditions.]

[Optionally include related issue, ticket, or incident only if known and real.]

## Why
[Explain why this mattered. Include user impact, business impact, operational impact, or why the fix was necessary now.]

## Root Cause
[Explain the technical cause of the issue if it can be inferred confidently from the diff, commits, or user context. If uncertain, do not guess.]

## Solution
[Summarize how the fix addresses the root cause at a high level. Explain the logic of the fix without narrating every line of the diff.]

## Changes
- [Core fix in business logic, validation, control flow, or data handling]
- [Supporting fix in related layer such as UI, API, service, integration, or persistence]
- [Tests added or updated]
- [Config, migration, or fallback handling if relevant]

## Review Focus
- [Critical logic branch or validation change]
- [Potential regression area]
- [Any tricky or non-obvious part of the fix]
- [Specific place where reviewer attention is most valuable]

## Testing
- [x] Reproduced or validated the original failing scenario
- [x] Verified the fix works in the expected path
- [x] Checked relevant edge cases
- [x] Considered regression impact in nearby flows
- [x] Added or updated tests where appropriate

## Documentation Impact
[State one of the following:
- which existing docs were updated and why
- which new doc was added and why
- no documentation update required because the fix does not add durable non-obvious knowledge]

## Risks and Rollout
[Include only if relevant: deploy concerns, monitoring notes, rollback considerations, partial risk, follow-up cleanup, or known limitations.]

Writing guidance:
- explain the bug in terms a reviewer can quickly understand
- prioritize clarity over technical noise
- make sure the reviewer can connect problem, cause, and fix
- call out regressions or risky behavior explicitly
- do not invent issue counts, incident details, screenshots, or rollout notes
- if the exact root cause is not certain, avoid overstating confidence