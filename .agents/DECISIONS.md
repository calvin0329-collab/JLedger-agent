# Decisions

<!--
## <decision-id> — <title> — <date>
- Context:
- Options:
- Decision:
- Why:
- High effort used? no | yes (which seat / blocker / why medium was insufficient / result)
-->
## P0 — 2026-12-14
- Use the original public JLedger-agent main 703d844 per owner plan. Keep work local on ios/p0-core-mobile. Do not publish, push or use live data. Use temporary detached worktrees for parallel tasks.
- Owner requested no Claude, then excluded Carbon. Retain historical Carbon records. For remaining calls use Sol for logic, Neon for mobile and read-only Sol reviews, user-configured Astra 6.3 for Neon review. Use xflow dispatch --read-only for Neon because the Gemini reviewer alias selects Carbon. Hydrogen is disabled in xflow. Antigravity reports n/a for actual model and effort, so the Gemini labels refer to requested seats.
- P0 is about preserving behavior. High-effort read-only reviews cover possible loss of classification or money integrity. A local TypeScript 5.6.3 probe using server rootDir reproduced TS6059 for a direct external import. Apply the mirror fallback at the existing server/src/constants.ts path to preserve original inputs. Keep all root and server build settings intact.
- The owner explicitly chose a core copy and a parity check for the private refund helper. Do not edit server/src/actions.ts or run it to obtain test fixtures.
- Keep P1 and P3 closed until all P0 checks pass. The plan lists seven new table names under a heading that says six (statement_imports and statement_lines are separate). Resolve before P1 migration work.

## Mac handoff — 2026-12-14
The owner authorized creating and pushing only ios-p0 for handoff. No merge, release or main push. This supersedes the earlier local-only instruction for this one push. Continue on the Mac from .agents/HANDOFF.md. Keep usage and raw logs local.
