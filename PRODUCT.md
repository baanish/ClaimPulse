# Product

## Register

product

## Users

The primary user for this demo is a hackathon judge watching a 60-second screen recording. The interface should look like a believable meeting tool used by a product manager during a live readiness sync, but every design decision is optimized for fast comprehension on video rather than long-term daily operation.

## Product Purpose

ClaimPulse verifies a risky meeting claim at the moment it is spoken. In the demo, the product manager views a generic Arbor Labs standup slide, hears the engineer make a provider speed and cost claim, clicks a verify action, and sees ClaimPulse post an overlay grounded in the recent transcript and synthetic internal evidence.

## Prototype Scope

This is not a usable product yet. It is a demo of a workflow enabled by Cerebras speed: claim verification can be fast enough to stay inside a live meeting instead of becoming follow-up work after the call.

Accepted trade-offs for the hackathon:

1. Slack evidence is mocked with realistic-ish fictional company, workspace data.
2. ExaSearch integration was planned but dropped.
3. The UI and evidence model are tuned for a 60-second demo video, not day-to-day use.
4. Arbor Labs, the workspace data, and the run reports are fictional demo fixtures.

## Brand Personality

Calm, decisive, credible. ClaimPulse should feel meeting-native and enterprise-trustworthy, with one sharp dramatic moment when the contradiction lands.

## Anti-references

Do not make this feel like an analytics dashboard, landing page, generic SaaS hero, or developer trace viewer. Avoid card-heavy dashboard grids, decorative gradients, oversized marketing copy, and UI that requires viewers to read many panels to understand the story.

## Design Principles

1. Show the meeting first: shared screen, participants, and call controls should establish the context immediately.
2. Make the click motivated: the product manager should have a clear reason to verify after the engineer's claim.
3. Let the correction interrupt the meeting: the contradiction should appear as an overlay on the shared screen, with a visible chime cue for the recording.
4. Keep evidence compact: the video needs one clear correction and one or two proof points, not a report.
5. Preserve the speed story: timer and provider status should remain visible without turning the UI back into a dashboard.

## Accessibility & Inclusion

This is a 60-second demo video surface, not a production accessibility pass. Maintain readable contrast, avoid text overflow, and respect reduced-motion settings where practical so the recording remains legible.
