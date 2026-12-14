# Contributing

Thanks for your interest in JLedger.

## Ground rules

- Read `AGENTS.md` first — the product rules there (approval-first bookkeeping,
  pending never counts in statistics, three-layer detail must foot to the
  total, no invented line items) are non-negotiable.
- Never commit real financial data, receipts, account numbers, or personal
  information. This repository is code only; the ledger starts empty.
- Keep amounts as integer cents. Never use floats for money.
- Match the existing iOS 26 Liquid Glass design language; check both light
  and dark mode before submitting UI changes.

## Development

The app is a Muse Space (React + TypeScript client, server actions,
Drizzle migrations). Type-check with:

```sh
bun run typecheck
```

## Pull requests

- One change per PR, with a short description of what and why.
- Note any database migration your change needs.
- UI changes: include before/after screenshots in light and dark mode.
