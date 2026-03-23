## Template: documentation-update

Use this template when the branch mainly adds, restructures, or improves documentation rather than application behavior.

Goals:
- explain what documentation changed
- clarify why the documentation was needed or insufficient before
- help reviewers validate technical accuracy and usefulness
- leave a durable record of what knowledge was added or clarified

Template:

# [Short PR title]

## Documentation Update
[Describe what documentation was added, updated, clarified, or reorganized.]

## Why
[Explain why this documentation change was needed. Include missing knowledge, recurring confusion, onboarding issues, support burden, architecture clarification, operational guidance, or domain understanding.]

## Changes
- [New section, guide, runbook, or explanation added]
- [Existing doc clarified or expanded]
- [Links, examples, diagrams, caveats, or troubleshooting added]
- [Structure or navigation improvements if relevant]

## Review Focus
- [Technical accuracy]
- [Completeness of explanation]
- [Terminology consistency]
- [Any tricky section that should be reviewed carefully]

## Documentation Impact
[This PR is itself a documentation change. Mention the docs updated or added and why they are the correct place for this knowledge.]

## Risks and Rollout
[Include only if relevant: outdated neighboring docs, follow-up documentation needed, or operational dependency on these docs being adopted.]

Writing guidance:
- focus on what knowledge was missing and why it matters
- do not describe documentation edits as if they were product features
- prefer durable explanations over verbose summaries
- make it easy for reviewers to verify whether the docs are accurate, useful, and placed in the right location
- do not invent support numbers, incidents, or usage metrics unless they are known