# AI Game Factory — methodology

Color Pulse is the first experiment of a future *AI Game Factory*: a repeatable, low-cost,
AI-assisted pipeline for small mobile browser games. This file is **reusable methodology**,
not a backlog for Color Pulse. Nothing here asks for new systems in this game.

Labels used: **Adopted** = practised in this project · **Proposed framework** = defined but
not calibrated · **Hypothesis** = unproven idea.

## Experiment objectives
1. Deliver a finished playable mobile browser game.
2. Learn and validate a repeatable AI-assisted development pipeline.
3. Minimize additional financial expenditure.
4. Understand and reduce AI resource consumption.
5. Identify reusable technical components for future games.
6. Develop a prototype complexity assessment framework.
7. Develop an investment and product validation decision framework.
8. Validate knowledge transfer between AI agents.

The original prototype target was ~8 hours; actual elapsed time was not reliably measured
([COST_LOG.md](COST_LOG.md)).

## Pipeline (as practised, M1–M4)
1. Product Owner sets priorities → ChatGPT writes a milestone spec (CP-xxx) with acceptance criteria.
2. Claude Code implements on the permitted branch, runs typecheck/test/build and browser
   smoke tests, opens a PR with verified vs. unverified results. No merge, no tag.
3. ChatGPT reviews PR + CI; Product Owner playtests on a real iPhone ([PLAYTESTS.md](PLAYTESTS.md)).
4. Corrective iteration (e.g. CP-003A, CP-004A) if needed → acceptance → merge → release tag.
5. Documentation checkpoint (this protocol).

## Adopted production principles
1. **Zero Extra Cost** — existing subscriptions and free infrastructure until commercial validation justifies spending; no paid services without Product Owner approval.
2. **Scope Lock** — implement only the approved milestone scope.
3. **Timeboxing** — explicit timeboxes; report incomplete work instead of overrunning.
4. **Budget Gate** — approval before exceeding financial or resource limits.
5. **Token Efficiency** — minimal context, no repeated analysis, concise reports, no unrelated changes.
6. **Model Routing** — choose models by complexity, capability and cost. Cheaper models do not necessarily consume fewer tokens.
7. **Agent Specialization** — separate design, implementation and review. May spread subscription usage; total token savings **not demonstrated**.
8. **Context on Demand** — load only relevant files and docs ([AGENTS.md](../AGENTS.md) reading order).
9. **Data-Driven Architecture by Default** — separate logic, balance data, feedback, UI, infrastructure; expose, validate and version tuning parameters (CP-004).
10. **Tuning over Coding** — change parameters before rewriting systems (CP-004A).
11. **Modular Architecture and Reusability** — reuse where practical, no premature abstraction; extract a Game Starter Kit only after this prototype is completed and reviewed.
12. **Automated QA** — reproducible tests and CI against regressions.
13. **Low Mechanics Coupling** — complexity grows with interactions, not only feature count.
14. **Systemic Gameplay** — prefer replayability from interacting rules over continuous handcrafted content, where appropriate.
15. **Lean Validation** — validate hypotheses before expanding production investment.
16. **Go/No-Go Decisions** — explicit gates before further development, monetization or acquisition spend.
17. **External Project Memory** — project knowledge lives outside AI conversations.
18. **Documentation as Code** — docs versioned with the project.
19. **Single Source of Truth** — authoritative information in GitHub.
20. **Decision Logging** — keep reasons and rejected alternatives ([DECISIONS.md](DECISIONS.md)).
21. **Context Checkpoint and Handoff** — update state after accepted milestones; any agent can take over ([HANDOFF.md](HANDOFF.md)).
22. **Agent Independence** — no dependency on one model or chat history.
23. **Stop Criteria** — stop at acceptance criteria; after three materially different failed approaches, report the blocker.
24. **Documentation First** — create a minimal documentation structure at project initialization, before implementation.
25. **Event-Driven Documentation** — update the relevant documents after decisions, code changes, configuration changes, playtests and accepted milestones; no arbitrary calendar-based rewriting.
26. **Documentation as Definition of Done** — a task is complete only when its relevant documentation and decision records are current. Unrelated documents need not be updated.
27. **Minimum Sufficient Documentation** — capture enough context to reconstruct the project and its rationale; concise documents and links instead of duplication.
28. **Communication Efficiency** — minimum sufficient response length; do not repeat information already in project documentation; Product Owner explanations generally ≤ 300 words; do not duplicate a specification across separate architecture, risk and acceptance sections; store detailed technical information in GitHub; reports prioritize results, deviations, risks and next action.

## Proposed framework A — Prototype Complexity Score (PCS)
Experimental internal heuristic, **not** an industry metric, **uncalibrated**.
Eight dimensions rated 0–5: core mechanics · gameplay systems · graphics & effects · UI/UX ·
backend · integrations · technical novelty · design uncertainty. Total 0–40.

| Total | Tier |
|---|---|
| 0–10 | micro prototype |
| 11–20 | small prototype |
| 21–30 | complex prototype |
| 31–40 | large prototype |

Illustrative Color Pulse score: 1 + 1 + 2 + 1 + 0 + 0 + 1 + 1 = **7/40** (micro).
It cannot yet predict token usage or cost; calibration needs measured data ([COST_LOG.md](COST_LOG.md)).

## Proposed framework B — Game portfolio selection
Rate concepts on market potential, development complexity, reuse potential, content
dependency and systemic replayability. Prefer portfolios that share mechanics, UI, effects,
infrastructure and tooling where commercially sensible. Never prioritise reuse over product
quality or market demand.

## Proposed framework C — Reverse unit economics
`Break-even players = Fixed costs / (Net LTV per player − CAC per player)`, valid only when
contribution per player is positive. Do not double-count acquisition. Keep separate:
development, operating, validation/acquisition costs; include labour opportunity cost when
relevant. All results are **scenarios** until real LTV, CAC and retention data exist.

## Proposed framework D — Product investment gates
Concept validation → First playable → Player validation → Monetization validation → Scaling.
Advance only when evidence justifies the next investment. **Color Pulse has passed "first
playable" internally and has not undergone player or commercial validation.**

## Future optimization hypotheses (unproven — do not present as savings)
- Shared repositories/modules may reduce repeated implementation.
- Parallel agents may help independent tasks but add coordination and integration cost.
- Model routing may reduce monetary cost.
- Reusing mechanics and feedback systems across a portfolio may reduce effort.
- Asynchronous social features could reuse scores/session data more cheaply than handcrafted
  content — but still need backend, security, moderation, UI and operations assessment.

## Documentation maintenance protocol
Event-driven (principles 25–27):
- **During a task:** update only the documents relevant to the actual changes (code → TECH,
  rules/feel → GDD, balance JSON → CONFIG, new or changed decision → DECISIONS).
- **After a playtest:** append observations and resulting decisions to PLAYTESTS (and DECISIONS).
- **At milestone acceptance:** reconcile PROJECT_STATUS, ROADMAP and HANDOFF (checklist below).
- **Before a new agent takes over:** verify that HANDOFF and PROJECT_STATUS match GitHub
  (current `main`, latest release tag, open PRs).

Milestone-acceptance checklist (the implementing agent proposes, reviewers confirm):
1. [PROJECT_STATUS.md](PROJECT_STATUS.md): release, current step, next step, open issues.
2. [ROADMAP.md](ROADMAP.md): milestone outcome and status.
3. [DECISIONS.md](DECISIONS.md): new or superseded decisions.
4. [PLAYTESTS.md](PLAYTESTS.md): append the playtest record.
5. [GDD.md](GDD.md) / [TECH.md](TECH.md) / [CONFIG.md](CONFIG.md): only what changed.
6. [COST_LOG.md](COST_LOG.md): add a row with whatever was actually measured.
7. Limitations and [HANDOFF.md](HANDOFF.md): keep current.

Detailed implementation history stays in Git history, PRs and release notes; do not copy
whole PR reports into multiple documents.
