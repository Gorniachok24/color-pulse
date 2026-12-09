# AGENTS.md — entry point for any AI agent

Model-independent onboarding for COLOR PULSE. Claude-specific notes: [CLAUDE.md](CLAUDE.md)
(same rules). Full handoff: [docs/HANDOFF.md](docs/HANDOFF.md).

## Start of every task
1. Read [docs/PROJECT_STATUS.md](docs/PROJECT_STATUS.md) first.
2. Verify live state — do not trust docs or memory blindly:
   `git fetch origin main --tags`, current `main` commit, latest release tag, open PRs.
   Report any mismatch with PROJECT_STATUS before changing code.
3. Read only the documents relevant to the assigned task:

| Task touches | Read |
|---|---|
| Rules, balance, feel | [docs/GDD.md](docs/GDD.md), [docs/PLAYTESTS.md](docs/PLAYTESTS.md) |
| Code, build, deploy | [docs/TECH.md](docs/TECH.md) |
| Balance JSON | [docs/CONFIG.md](docs/CONFIG.md) |
| Why something is the way it is | [docs/DECISIONS.md](docs/DECISIONS.md) |
| Planning, process, cost | [docs/ROADMAP.md](docs/ROADMAP.md), [docs/METHODOLOGY.md](docs/METHODOLOGY.md), [docs/COST_LOG.md](docs/COST_LOG.md) |

## Rules
- Implement only the approved task (CP-xxx). No future milestones, no new features without approval.
- Preserve accepted decisions ([DECISIONS.md](docs/DECISIONS.md)); propose changes, don't make them silently.
- Zero extra cost: no paid services, no new dependencies without approval.
- `src/core/**` stays pure (no Phaser/DOM) and unit-tested; balance values come from config.
- Never commit to `main`; work on a branch, open a PR, **do not merge or tag**.
- Don't modify unrelated files. Keep reports concise.
- Before reporting done run `npm run check` (typecheck + test + build) and report real output.
- Separate **verified** results from **assumptions**; never claim real-device or audio
  verification from emulation; never invent token counts, costs or durations.
- Report blockers exactly with the minimal human action needed. Stop after three materially
  different failed approaches.
- Stop when acceptance criteria are met.
- After an accepted milestone, update docs per the
  [maintenance protocol](docs/METHODOLOGY.md#documentation-maintenance-protocol).
- No secrets, credentials or personal data in the repository.
