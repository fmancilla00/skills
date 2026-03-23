## Template: dependency-update

Use this template when the branch mainly updates libraries, frameworks, SDKs, tooling, runtime versions, or related configuration required by those updates.

Goals:
- explain what dependency was updated and why
- surface any compatibility, security, runtime, or maintenance implications
- help reviewers assess risk quickly
- leave a durable record of why the update was made and how it was validated

Template:

# [Short PR title]

## Update Summary
[Describe which dependency or group of dependencies was updated and the main reason for the update.]

## Why
[Explain the motivation: security fix, bug fix, compatibility, support policy, maintenance, performance, ecosystem alignment, or required upgrade path.]

## Changes
- [Dependency A updated from X to Y]
- [Dependency B updated from X to Y]
- [Config, code, build, or runtime changes required by the update]
- [Tests or compatibility adjustments if relevant]

## Breaking Changes
[State whether there are breaking changes. If none, say so clearly. If there are, summarize their practical impact.]

## Review Focus
- [Compatibility-sensitive area]
- [Build, runtime, deployment, or integration risk]
- [Specific change where reviewer attention is most valuable]

## Testing
- [x] Dependency installation and lockfile changes verified
- [x] Relevant test suite executed
- [x] Affected flows validated manually when appropriate
- [x] Build or runtime behavior checked when relevant

## Documentation Impact
[State one of the following:
- which existing docs were updated and why
- which new doc was added and why
- no documentation update required because the update does not add durable non-obvious knowledge]

## Risks and Rollout
[Include only if relevant: deployment notes, monitoring concerns, rollback considerations, phased rollout, or follow-up work.]

Writing guidance:
- explain the practical reason for the update, not just the version bump
- call out risk clearly if behavior could change
- mention code or config changes required by the upgrade
- do not invent CVEs, impact levels, or compatibility guarantees
- if the update is low risk, say so only when the repo evidence supports it