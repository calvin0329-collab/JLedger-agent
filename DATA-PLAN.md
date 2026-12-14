# Data Plan

No external data sources: the artifact is populated by user input and its own actions.

Since the smart-classification upgrade, the category taxonomy is data, not code: `categories` / `subcategories` tables (seeded once from the base 14-category taxonomy in `server/src/constants.ts`; existing transaction category strings map 1:1, so statistics are unchanged), `classification_rules` (the user's learned rules, written only by their corrections / approvals / merges through the UI or actions), and `category_proposals` (new-category / merge / reclassify suggestions that apply only on user approval). Suggestion confidence and basis are stored on each pending transaction (`suggestion_confidence`, `suggestion_note`, `proposed_category`, `proposed_subcategory`). No data leaves the artifact; no third-party source is consulted at runtime.
