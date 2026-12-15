You are codex:sol (gpt-6.2-sol, medium). Repair round 1 (`p1-schema-repo-fix1`) for the 5 FAIL items from high-effort Gemini Neon review. Touch ONLY the owned files below; do not refactor unrelated code.

## Owned files
- `apps/mobile/src/data/repo.ts`
- `apps/mobile/src/data/expo-db.ts`
- `apps/mobile/tests/schema-migrations.test.ts`
- `apps/mobile/tests/repo-parity.test.ts`

## Required fixes (exact scope)
1. `apps/mobile/src/data/repo.ts` (`deleteCategory`, ~L579-586): When migrating transactions of a deleted custom category to `fallback` (`Other Income` / `Uncategorized`), also scrub each row's `lineItems` JSON so any item with `item.subcategory !== TAX_SUBCATEGORY` has `subcategory: ""` (preserving `TAX_SUBCATEGORY`). Add a regression test in `repo-parity.test.ts` that creates a custom category + subcategory, adds a transaction with line items (including one `TAX_SUBCATEGORY` item and one custom-subcategory item), calls `deleteCategory`, and verifies `updateTransaction` on the migrated row succeeds and `TAX_SUBCATEGORY` is preserved while the deleted subcategory is cleared.
2. `apps/mobile/src/data/repo.ts` (`createCategory`, ~L495-505): Check for archived categories with the same `name` (not just `archived = 0`). If an archived category with `name` exists, either reactivate/unarchive it cleanly (updating `archived: 0`, `displayName: args.name`, `type: args.type`, `icon`, `color`, `sort`) OR reject with a clear Chinese error `分类「${args.name}」已存在或已归档` — pick reactivate-if-archived or clean error (prefer reactivating only if `isSystem === 0`, otherwise clear error, or clean error consistently) and add a test covering `mergeCategories` followed by `createCategory` with the same name so raw SQLite `UNIQUE constraint failed` never leaks.
3. `apps/mobile/src/data/expo-db.ts` (~L28): Guard `sqlite.execSync("ROLLBACK")` inside `try { sqlite.execSync("ROLLBACK"); } catch {}` so a rollback failure never hides the original error thrown by `fn()`.
4. `apps/mobile/tests/schema-migrations.test.ts` (L55-63 and L93): Fix the two `TS2769` strict typecheck errors (`on_delete: key.onDelete?.toUpperCase() ?? "NO ACTION"`, and `[...(SUBCATEGORIES[row.name] ?? [])]`).
5. `apps/mobile/tests/repo-parity.test.ts` (L63-67): Fix the expected January `bySubcategory` array to match `scripts/seed-fake.ts` (`fake-tx-jan-refund` has `subcategory: "蔬菜水果"`, so expected is `[{ category: "Salary", subcategory: "工资", totalCents: 251000 }, { category: "Groceries", subcategory: "蔬菜水果", totalCents: 5705 }]`).

## Verification (run in `apps/mobile`)
- `bun run typecheck` (exit 0)
- `bun test ./tests` (all tests pass, 0 fail)
Report changed files, exact test/assertion counts, and how you confirmed the new regression tests catch the old bugs.
