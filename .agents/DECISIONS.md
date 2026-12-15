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

## P1 — 2026-12-14
- **Schema & 7-table resolution**: Preserve exact column, default, nullability, and index parity for all 9 Muse tables from `server/src/schema.ts` (`deleteAccount` archives `archived = 1`, leaving transactions intact). Add `transactions.(fingerprint, updated_at, origin_ref)` and create **7** separate new tables (`chat_messages`, `chat_summary`, `attachments`, `pending_actions`, `statement_imports`, `statement_lines`, `outbox`), resolving the "6 vs 7" prose discrepancy in `docs/ios-plan.md`.
- **Fingerprint non-uniqueness**: `transactions.fingerprint` is a **non-unique** indexed duplicate-detection hint so legitimate identical same-day expenses are never blocked by a `UNIQUE` constraint.
- **Migrations & driver parity**: Use versioned, transactional SQL migrations (`schema_migrations`), enforce and verify `PRAGMA foreign_keys = ON` on both `expo-sqlite` and `bun:sqlite` drivers, and preserve user-renamed `categories.display_name` across restarts and re-seeding.
- **Export / Import integrity**: JSON export/import (`schemaVersion: 1`) uses **replace** semantics inside a single atomic SQLite transaction with strict Zod + referential integrity validation (rejecting malformed rows, duplicate IDs, orphan references, unsafe cent values, and unsupported schema versions with full rollback), preserves `sqlite_sequence` so deleted high IDs round-trip cleanly without breaking `AUTOINCREMENT`, and exports `attachments` as metadata-only in P1 (no binary bytes).
- **Task separation & L3 routing**: Separate destructive export/import (`p1-export-import`, L3) from repository/schema (`p1-schema-repo`, L3). Classify UI destructive import confirmation & replacement as L3 (`p1-ui` reviewed by `codex:astra` `gpt-6.3-astra` high). Keep P1 commits on `ios-p0` per `TASKS.md` while conserving Codex's remaining ~8% weekly quota.
- High effort used? yes (`gemini:neon RO high` for `p1-schema-repo` and `p1-export-import`; `codex:astra` high for `p1-ui` and any coordinator-authored L3 gate code).
