# Resource and cost log

## Verified / reported facts
- **Additional project infrastructure expenditure reported so far: $0** (GitHub, GitHub
  Actions and GitHub Pages free tiers; no paid services or dependencies).
- Existing AI subscriptions are used (ChatGPT, Claude). **Subscription fees are not zero
  total development cost**; they are simply not incremental to this project.
- **Actual token consumption has not been reliably measured.** The agent environment did not
  expose token counts during M1–M4.
- **Exact elapsed development time has not been reliably measured.** (Original target ~8 h.)
- **No verified monetary savings** from model routing, agent specialization or reuse.

Subscription usage percentages (e.g. a plan's usage meter) cannot be reliably converted into
exact token counts: limits, weighting by model and windows are not published as fixed
conversions. Record them only as "usage before/after", never as tokens.

**Rule:** never invent token counts, costs or durations. Use *N/A* or *Not measured*.

## Task log

| Task | Milestone | Model / agent | Est. complexity | Planned timebox | Actual elapsed | Input / output tokens | Subscription usage before → after | Additional cost | Iterations | Outcome | Notes |
|---|---|---|---|---|---|---|---|---|---|---|---|
| CP-001 | M1 | Claude Code (impl.), ChatGPT (spec/review) | N/A | ~8 h prototype target (overall) | Not measured | Not measured | Not measured | $0 | 1 + push retry | accepted, v0.0.1 | push initially blocked (403) until repo access granted |
| CP-002 | M2 | same | N/A | 90 min | Not measured | Not measured | Not measured | $0 | 1 | accepted, v0.1.0 | |
| CP-003 | M3 | same | N/A | Not recorded | Not measured | Not measured | Not measured | $0 | 1 | superseded by CP-003A fix | audio inaudible on device |
| CP-003A | M3 | same | N/A | 30 min | Not measured | Not measured | Not measured | $0 | 1 | accepted, v0.2.0 | |
| CP-004 | M4 | same | N/A | 45 min | Not measured | Not measured | Not measured | $0 | 1 | accepted | |
| CP-004A | M4 | same | N/A | 10 min | Not measured | Not measured | Not measured | $0 | 1 | accepted, v0.3.0 | |
| CP-DOC-001 | checkpoint | same | N/A | 30 min | Not measured | Not measured | Not measured | $0 | 2 (final adjustment) | accepted | |
| CP-005 | M5 | same | N/A | 60 min (incl. 10 min smoke) | ~10 min by container clock (12:00→12:10 UTC); tool time only, not verified as wall-clock effort | Not measured | Not measured | $0 | 2 (1 review correction) | accepted, v0.4.0 | full 9,000-session experiment: 2.65 s / 2.54 s runtime |
| CP-006 | M6 | same | N/A | 30 min | Not measured (container clock not a reliable effort measure; ~17 min of it waited on a network-access approval) | Not measured | Not measured | $0 | 1 | accepted, v1.0.0 (PT-006 9/9) | live-site check needed a new personal cloud environment allowing gorniachok24.github.io (no cost) |
| CP-006A | closure | same | N/A | 10 min | Not measured | Not measured | Not measured | $0 | 1 | in review | documentation only |

Add one row per task. Fill "Est. complexity" with a PCS score ([METHODOLOGY.md](METHODOLOGY.md#proposed-framework-a--prototype-complexity-score-pcs)) once the framework is used.
