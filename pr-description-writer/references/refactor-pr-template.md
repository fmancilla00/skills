## Template: refactor

Use this template when the branch mainly reorganizes, extracts, simplifies, or restructures code without intending to change externally visible behavior.

Goals:
- explain why the refactor was needed now
- clarify the structural improvements introduced
- make explicit what behavior should remain unchanged
- help reviewers focus on behavior preservation and boundary changes
- leave a durable record of why the codebase was reshaped this way

Template:

# [Short PR title]

## Refactoring Goal
[Describe what was restructured and why. Explain the current problem in the codebase and the intended target state after the refactor.]

## Why
[Explain why this refactor was necessary now. Include maintainability, reusability, separation of concerns, testability, future feature support, performance structure, or architectural alignment.]

## Approach
[Summarize the refactor at a high level. Explain how responsibilities were moved, extracted, or reorganized without narrating the diff line by line.]

## What Changed
- [Extraction into service, hook, module, helper, or component]
- [Responsibility moved between layers or boundaries]
- [Validation, orchestration, or dependency cleanup]
- [Tests reorganized, updated, or expanded]
- [Supporting structure or naming improvements if relevant]

## What Did Not Change
- [User-facing behavior expected to remain the same]
- [API contracts or external interfaces that remain stable]
- [Database or persistence shape that remains unchanged]
- [Integration behavior that should not be affected]

## Review Focus
- [Behavior-preservation areas]
- [Tricky extraction or delegation boundaries]
- [Any area where subtle regressions could have been introduced]
- [Specific place where reviewer feedback is most valuable]

## Verification
- [x] Existing behavior validated in key flows
- [x] Existing tests still pass or were updated appropriately
- [x] Added focused tests where structure changed significantly
- [x] Checked for regressions in areas affected by extraction or movement

## Documentation Impact
[State one of the following:
- which existing docs were updated and why
- which new doc was added and why
- no documentation update required because the refactor does not add durable non-obvious knowledge]

## Risks and Rollout
[Include only if relevant: migration of internal ownership, subtle regression risk, temporary duplication, follow-up cleanup, or rollout considerations.]

Writing guidance:
- be explicit that the intent is structural improvement, not behavior change
- clearly separate what changed internally from what should remain stable externally
- explain why the new structure is better
- help reviewers review mechanically when the diff is large
- do not invent impact, benchmarks, or future roadmap details unless they are known
- if there is any intended behavior change, do not hide it under refactor language