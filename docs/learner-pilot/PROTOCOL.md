# Learner Pilot Validation Protocol

Status: **planned protocol — no learner study has been conducted or results collected.**

## Purpose

Validate whether The Last Sysadmin helps its intended learners complete realistic IT tasks, understand why solutions work, retain skills, and recover from mistakes. This is a formative product study, not a certification exam validation or a claim of proven educational efficacy.

## Study design

Run a moderated, task-based pilot with **12–20 participants**. Recruit across these experience bands:
- New to IT / career changers (at least 4)
- Students or recent graduates (at least 4)
- Entry-level IT, help-desk, NOC or junior sysadmin staff (at least 4)

Participants may fit more than one band. Record experience band only; do not collect employer names, personal account credentials, or unnecessary demographic information. If the cohort is smaller, report the actual count and treat findings as exploratory.

Each participant completes:
1. A short baseline knowledge check for the chosen track.
2. Three representative learning tasks in one track (Linux or Networking); a subset should complete a second track if time permits.
3. A matched post-task knowledge check using different but equivalent questions.
4. A delayed recall check 7–14 days later, if the participant agrees.
5. The feedback instrument in `INSTRUMENT.md`.

Allow participants to use normal in-product help. Record help usage and task completion; do not coach unless a safety or accessibility issue requires intervention. Note any intervention.

## Task selection

Choose tasks that represent actual entry-level work, not only navigation or trivia:
- Linux: inspect system state, diagnose a permissions/service/process issue, apply a safe correction and verify the outcome.
- Networking: inspect addressing/routing or switching state, identify a fault, make a targeted configuration change and verify connectivity.
- Knowledge: explain the diagnosis, expected evidence and rollback/verification step in their own words.

Use the same task brief and success rubric for all participants in a track. Keep task variants equivalent in difficulty. Record the app version, browser, device class and track.

## Measures

Collect:
- Task success: objective met and verified, partially met, or not met.
- Time to completion, excluding breaks and facilitator interruptions.
- Help/hint usage and number of failed attempts.
- Critical misconceptions or unsafe actions.
- Baseline-to-post knowledge change (paired scores).
- Delayed recall where collected.
- Perceived clarity, confidence, relevance and friction.
- Accessibility blockers and technical failures.

Do not treat time alone as learning. A slower learner who explains the reasoning and verifies the result may demonstrate stronger mastery than a fast guess.

## Analysis and release gates

Report denominators and missing data for every metric. Separate results by experience band and track when sample sizes permit; do not imply statistical significance from a small convenience sample.

Suggested **formative launch gates** (pre-register before testing):
- At least 80% of participants complete each core task without facilitator intervention.
- At least 70% show a positive paired knowledge-score change; report median percentage-point change as well.
- At least 80% can explain the verification step for each core task.
- No unresolved critical safety, security, privacy or data-loss issue.
- No repeated blocker that prevents a participant group from completing a core learning path.
- At least 75% rate task instructions and feedback as clear (4 or 5 on a 5-point scale).

These are internal product thresholds, not externally validated educational standards. A gate is **not met** when evidence is missing; do not substitute anecdotal praise.

## Stop / escalation criteria

Pause the affected task immediately if it causes unintended destructive changes, exposes another learner's data, reveals credentials/secrets, or teaches a materially unsafe practice. Log the issue without storing secrets or personal data, notify the product owner, and resume only after remediation and retest.

Pause an individual session if the participant withdraws, becomes uncomfortable, or encounters an accessibility barrier that makes the task unusable. Participation is voluntary and has no effect on access to the product.

## Consent and data handling

Before a session, explain the purpose, activities, approximate duration, what is recorded, retention period, and how to withdraw. Obtain affirmative consent before recording screen/audio or collecting identifiable information. Prefer facilitator notes and pseudonymous participant codes over recordings.

Do not ask participants to share passwords, API keys, payment details, private work data, or production system access. Use test accounts and synthetic lab data. Store the participant-code key separately from results and delete it when follow-up is complete. Restrict raw notes to the study team and set a documented deletion date before recruitment.

This protocol is an operational template, not legal advice or a substitute for an appropriate privacy review.

## Deliverables

The pilot owner must publish:
- Cohort description and actual participant count.
- App build/version and task definitions.
- Aggregated task, knowledge and usability results with denominators.
- Critical incidents and accessibility findings.
- Prioritized issues with owner, severity and retest evidence.
- A gate-by-gate decision: pass, fail or insufficient evidence.

Do not publish participant identities, raw recordings, or small-group details that could identify an individual.
