import { expect, spyOn, test } from "bun:test";
import {
  addAccount, addTransaction, ensureTaxonomySeeded, exportLedgerJson, exportTransactionsCsv,
  getMonthOverview, getNetWorth, importLedgerJson, renameCategory, runMigrations, serializeLedgerJson,
  setCategoryBudget, setMonthlyBudget, validateLedgerExport, type LedgerDb, type LedgerExportV1,
} from "../src/data";
import { openBunLedgerDb } from "../src/data/bun-db";

const exportedAt = new Date("2400-03-01T12:34:56.789Z");
const timestamp = exportedAt.getTime();
const purchase = {
  date: "2400-02-29", type: "expense", category: "Groceries", amountCents: 1500,
} as const;
const ledgerTables = {
  accounts: "id",
  transactions: "id",
  budgets: "id",
  net_worth_snapshots: "month",
  settings: "key",
  categories: "id",
  subcategories: "id",
  classification_rules: "id",
  category_proposals: "id",
  chat_messages: "id",
  chat_summary: "id",
  attachments: "id",
  pending_actions: "id",
  statement_imports: "id",
  statement_lines: "id",
  outbox: "id",
} satisfies Record<keyof LedgerExportV1["tables"], string>;

function testLedger() {
  const ledger = openBunLedgerDb(":memory:");
  runMigrations(ledger);
  ensureTaxonomySeeded(ledger);
  return ledger;
}

function populateLedger(ledger: LedgerDb, label = "纸鲸", highId = 120) {
  const { raw } = ledger;
  const accountId = addAccount(ledger, { name: `${label}日用`, kind: "cash", openingBalanceCents: 20_000 }).id;
  const toAccountId = addAccount(ledger, { name: `${label}储蓄`, kind: "cash" }).id;
  const confirmed = addTransaction(ledger, {
    ...purchase, accountId, time: "09:15", merchant: `${label}市场`, originRef: "fixture:receipt",
    lineItems: [
      { name: "苹果", subcategory: "蔬菜水果", quantity: 2.5, unitPriceCents: 560, amountCents: 1400 },
      { name: "税费", subcategory: "税费", amountCents: 100 },
    ],
  }).id;
  addTransaction(ledger, { ...purchase, accountId, amountCents: -2345, merchant: "退货" });
  addTransaction(ledger, {
    ...purchase, date: "2400-03-01", accountId, toAccountId, type: "transfer",
    category: "Internal Transfer", amountCents: 5000,
  });
  const pending = addTransaction(ledger, {
    ...purchase, accountId, status: "pending", amountCents: 1000,
    lineItems: [{ name: "待审核项目", amountCents: 1000 }],
  }).id;
  raw.run(
    "UPDATE transactions SET created_at = ?, updated_at = ?, suggestion_confidence = 'low' WHERE id = ?",
    [timestamp - 12, timestamp + 7, pending],
  );
  raw.run("INSERT INTO accounts (id, name, kind, created_at) VALUES (?, '临时账户', 'cash', ?)", [highId, timestamp]);
  raw.run(
    `INSERT INTO transactions (id, type, amount_cents, category, date, updated_at, created_at)
     VALUES (?, 'expense', 100, 'Groceries', ?, ?, ?)`,
    [highId + 1, purchase.date, timestamp, timestamp],
  );
  raw.run("DELETE FROM transactions WHERE id = ?", [highId + 1]);
  raw.run("DELETE FROM accounts WHERE id = ?", [highId]);

  renameCategory(ledger, { category: "Groceries", displayName: `${label}菜篮` });
  setCategoryBudget(ledger, { category: "Groceries", limitCents: 45_000 });
  setMonthlyBudget(ledger, { amountCents: 120_000 });
  raw.run("INSERT INTO net_worth_snapshots VALUES (?, ?, ?)", ["2400-02", 20_845, timestamp]);
  raw.run("INSERT INTO net_worth_snapshots VALUES (?, ?, ?)", ["2399-12", -150, timestamp - 10]);
  raw.run(
    `INSERT INTO classification_rules (kind, pattern, category, subcategory, created_at)
     VALUES ('merchant', ?, 'Groceries', '蔬菜水果', ?)`,
    [`${label}市场`, timestamp],
  );
  raw.run(
    `INSERT INTO category_proposals (kind, proposed_name, tx_id, reason, created_at)
     VALUES ('new_category', '社区市集', ?, '待确认', ?)`,
    [pending, timestamp],
  );
  raw.run(
    "INSERT INTO chat_messages (id, role, content_json, created_at) VALUES (3, 'user', ?, ?)",
    [JSON.stringify({ text: `${label}市场的收据` }), timestamp],
  );
  raw.run("INSERT INTO chat_summary (upto_message_id, summary_text, updated_at) VALUES (3, '买菜收据', ?)", [timestamp]);
  raw.run(
    "INSERT INTO attachments (local_uri, sha256, ocr_text, ocr_confidence, status, created_at) VALUES (?, ?, ?, ?, 'read', ?)",
    [`file:///receipts/${label}.jpg`, "a1".repeat(32), "苹果", 0.9375, timestamp],
  );
  raw.run(
    "INSERT INTO pending_actions (tool_name, args_json, preview_json, created_at) VALUES (?, ?, ?, ?)",
    ["add_transaction", JSON.stringify({ amountCents: 1000 }), JSON.stringify({ title: "待审批" }), timestamp],
  );
  raw.run(
    "INSERT INTO statement_imports (id, account_id, period, file_name, created_at) VALUES (7, ?, ?, ?, ?)",
    [accountId, "2400-02", "纸鲸对账单.csv", timestamp],
  );
  raw.run(
    "INSERT INTO statement_lines (import_id, date, amount_cents, description, match_tx_id, match_status) VALUES (7, ?, ?, ?, ?, 'matched')",
    [purchase.date, -1500, `${label}市场`, confirmed],
  );
  raw.run("INSERT INTO outbox (kind, payload_json, tries, created_at) VALUES ('classify', ?, 2, ?)",
    [JSON.stringify({ messageId: 3 }), timestamp]);
  return { accountHigh: highId, transactionHigh: highId + 1 };
}

function tableSnapshot({ raw }: LedgerDb) {
  return Object.fromEntries(Object.entries(ledgerTables).map(([table, key]) => [
    table, raw.getAll(`SELECT * FROM "${table}" ORDER BY "${key}"`),
  ]));
}

function fullSnapshot(ledger: LedgerDb) {
  return {
    tables: tableSnapshot(ledger),
    sequences: ledger.raw.getAll("SELECT name, seq FROM sqlite_sequence ORDER BY name"),
    migrations: ledger.raw.getAll("SELECT * FROM schema_migrations ORDER BY version"),
  };
}

for (const destination of ["fresh", "populated"] as const) {
  test(`all 16 tables and deleted high IDs round-trip into a ${destination} ledger`, () => {
    const source = testLedger();
    const { accountHigh, transactionHigh } = populateLedger(source);
    const other = testLedger();
    if (destination === "populated") {
      populateLedger(other, "月鹿", 900);
    }
    const migrations = fullSnapshot(other).migrations;
    const expected = exportLedgerJson(source, { exportedAt });
    const serialized = serializeLedgerJson(source, { exportedAt, pretty: true });

    expect(Object.keys(expected.tables).sort()).toEqual(Object.keys(ledgerTables).sort());
    expect(Object.values(expected.tables).every((rows) => rows.length > 0)).toBe(true);
    expect(expected).toMatchObject({
      schemaVersion: 1, exportedAt: "2400-03-01T12:34:56.789Z", attachmentMode: "metadata_only",
      sequences: { accounts: accountHigh, transactions: transactionHigh },
    });
    expect(expected.tables.attachments).toEqual([{
      id: 1, localUri: "file:///receipts/纸鲸.jpg", sha256: "a1".repeat(32), ocrText: "苹果",
      ocrConfidence: 0.9375, status: "read", createdAt: timestamp,
    }]);
    expect(expected.tables.transactions[3]).toMatchObject({
      createdAt: timestamp - 12, updatedAt: timestamp + 7, status: "pending",
    });
    expect(expected.tables.net_worth_snapshots.map((row) => row.month)).toEqual(["2399-12", "2400-02"]);
    expect(serialized).toContain('\n  "schemaVersion": 1');
    expect(serializeLedgerJson(source, { exportedAt })).toBe(JSON.stringify(expected));
    expect(validateLedgerExport(serialized)).toEqual(expected);
    expect(importLedgerJson(other, destination === "fresh" ? serialized : expected)).toEqual({
      ok: true,
      counts: Object.fromEntries(Object.entries(expected.tables).map(([table, rows]) => [table, rows.length])),
    });

    expect(exportLedgerJson(other, { exportedAt })).toEqual(expected);
    expect(tableSnapshot(other)).toEqual(tableSnapshot(source));
    expect(fullSnapshot(other).migrations).toEqual(migrations);
    const month = "2400-02";
    const restoredOverview = getMonthOverview(other, { month, now: exportedAt, timeZone: "UTC" });
    expect(restoredOverview).toEqual(getMonthOverview(source, { month, now: exportedAt, timeZone: "UTC" }));
    expect(restoredOverview).toMatchObject({
      totalExpenseCents: -845, totalIncomeCents: 0, monthlyBudgetCents: 120_000,
    });
    expect(getNetWorth(other)).toEqual(getNetWorth(source));
    expect(getNetWorth(other).netWorthCents).toBe(20_845);
    expect(addAccount(other, { name: "后续账户", kind: "cash" }).id).toBe(accountHigh + 1);
    expect(addTransaction(other, purchase).id).toBe(transactionHigh + 1);
  });
}

test("sequence restoration floors at row IDs and clears stale entries for empty tables", () => {
  const ledger = testLedger();
  populateLedger(ledger);
  const backup = exportLedgerJson(ledger, { exportedAt });
  delete backup.sequences.accounts;
  backup.sequences.transactions = 1;
  backup.sequences.attachments = 0;
  backup.tables.attachments = [];
  importLedgerJson(ledger, backup);

  expect(ledger.raw.getFirst("SELECT seq FROM sqlite_sequence WHERE name = 'attachments'")).toBeNull();
  expect(addAccount(ledger, { name: "新账户", kind: "cash" }).id).toBe(3);
  expect(addTransaction(ledger, purchase).id).toBe(5);
});

type InvalidBackup = [name: string, modify: (backup: LedgerExportV1) => unknown, error: RegExp];

const invalidBackups: InvalidBackup[] = [
  ["invalid JSON", () => "{bad", /Invalid ledger JSON/],
  ["missing schemaVersion", ({ schemaVersion: _, ...rest }) => rest, /schemaVersion/],
  ...([0, 2, "1", 1.5] as const).map((schemaVersion): InvalidBackup => [
    `schemaVersion ${JSON.stringify(schemaVersion)}`, (backup) => ({ ...backup, schemaVersion }), /schemaVersion/,
  ]),
  ["attachment mode", (backup) => ({ ...backup, attachmentMode: "binary" }), /attachmentMode/],
  ["attachment bytes", (backup) => {
    Object.assign(backup.tables.attachments[0]!, { bytes: "cG5n" });
    return backup;
  }, /bytes/],
  ...([12.34, 100_000_000_01, -100_000_000_01, 0, NaN, Infinity, "1500"] as const)
    .map((amountCents): InvalidBackup => [
      `transaction cents ${String(amountCents)} (${typeof amountCents})`, (backup) => {
        Object.assign(backup.tables.transactions.find((row) => row.amountCents < 0)!, { amountCents });
        return backup;
      }, /amountCents/,
    ]),
  ["account cents", (backup) => {
    backup.tables.accounts[0]!.openingBalanceCents = 0.1;
    return backup;
  }, /openingBalanceCents/],
  ["budget cents", (backup) => {
    backup.tables.budgets[0]!.limitCents = 100_000_000_01;
    return backup;
  }, /limitCents/],
  ["net worth cents", (backup) => {
    backup.tables.net_worth_snapshots[0]!.netWorthCents = -100_000_000_01;
    return backup;
  }, /netWorthCents/],
  ["statement cents", (backup) => {
    backup.tables.statement_lines[0]!.amountCents = 0.5;
    return backup;
  }, /amountCents/],
  ...(["2026-02-30", "0000-01-01"] as const).map((date): InvalidBackup => [
    `date ${date}`, (backup) => {
      backup.tables.transactions[0]!.date = date;
      return backup;
    }, /date/,
  ]),
  ["time 24:00", (backup) => {
    backup.tables.transactions[0]!.time = "24:00";
    return backup;
  }, /time/],
  ...(["{bad", "{}", '[{"name":"坏明细","amountCents":1.5}]', '[{"name":"金额不符","amountCents":1}]'])
    .map((lineItems): InvalidBackup => [
      `confirmed lineItems ${lineItems}`, (backup) => {
        backup.tables.transactions[0]!.lineItems = lineItems;
        return backup;
      }, /lineItems/,
    ]),
  ["pending line item price", (backup) => {
    backup.tables.transactions.find((row) => row.status === "pending")!.lineItems =
      '[{"name":"坏单价","unitPriceCents":"100","amountCents":1000}]';
    return backup;
  }, /unitPriceCents/],
  ["invalid role", (backup) => {
    Object.assign(backup.tables.chat_messages[0]!, { role: "system" });
    return backup;
  }, /role/],
  ["duplicate snapshot month", (backup) => {
    backup.tables.net_worth_snapshots.push({ ...backup.tables.net_worth_snapshots[0]! });
    return backup;
  }, /Duplicate net_worth_snapshots\.month/],
  ["duplicate settings key", (backup) => {
    backup.tables.settings.push({ ...backup.tables.settings[0]! });
    return backup;
  }, /Duplicate settings\.key/],
  ["unknown sequence", (backup) => {
    backup.sequences.settings = 1;
    return backup;
  }, /settings/],
  ...([-1, 1.5, Number.MAX_SAFE_INTEGER + 1].map((sequence): InvalidBackup => [
    `invalid sequence ${sequence}`, (backup) => {
      backup.sequences.accounts = sequence;
      return backup;
    }, /accounts/,
  ])),
];

for (const [table, key] of [
  ["accounts", "id"], ["transactions", "id"], ["budgets", "category"],
  ["categories", "name"], ["attachments", "sha256"],
] as const) {
  invalidBackups.push([`duplicate ${table}.${key}`, (backup) => {
    const rows: Array<{ id: number }> = backup.tables[table];
    const duplicate = { ...rows[0]! };
    if (key !== "id") duplicate.id = 7000;
    rows.push(duplicate);
    return backup;
  }, new RegExp(`Duplicate ${table}\\.${key}`)]);
}

for (const [table, column] of [
  ["transactions", "accountId"],
  ["transactions", "toAccountId"],
  ["statement_imports", "accountId"],
  ["statement_lines", "importId"],
  ["statement_lines", "matchTxId"],
  ["chat_summary", "uptoMessageId"],
  ["category_proposals", "txId"],
] as const) {
  invalidBackups.push([`orphan ${table}.${column}`, (backup) => {
    Object.assign(backup.tables[table][0]!, { [column]: 7000 });
    return backup;
  }, new RegExp(`Orphan reference ${table}\\.${column}`)]);
}

test.each(invalidBackups)("rejects %s before opening a write transaction", (_name, modify, error) => {
  const ledger = testLedger();
  populateLedger(ledger);
  const before = fullSnapshot(ledger);
  const badBackup = modify(exportLedgerJson(ledger, { exportedAt }));
  const transaction = spyOn(ledger.raw, "transaction");
  expect(() => importLedgerJson(ledger, badBackup)).toThrow(error);
  expect(transaction).not.toHaveBeenCalled();
  expect(fullSnapshot(ledger)).toEqual(before);
});

test("refuses to replace a ledger with foreign key enforcement disabled", () => {
  const ledger = testLedger();
  populateLedger(ledger);
  const backup = exportLedgerJson(ledger, { exportedAt });
  const before = fullSnapshot(ledger);
  ledger.raw.exec("PRAGMA foreign_keys = OFF");

  expect(() => importLedgerJson(ledger, backup)).toThrow(/foreign key enforcement is disabled/);
  expect(fullSnapshot(ledger)).toEqual(before);
});

test("rolls back all rows, sequences and migrations when a late insert is aborted", () => {
  const source = testLedger();
  populateLedger(source);
  const ledger = testLedger();
  populateLedger(ledger, "月鹿", 900);
  const before = fullSnapshot(ledger);
  ledger.raw.exec(`
    CREATE TEMP TRIGGER reject_outbox BEFORE INSERT ON outbox
    BEGIN SELECT RAISE(ABORT, 'fixture abort during outbox insert'); END;
  `);

  expect(() => importLedgerJson(ledger, exportLedgerJson(source, { exportedAt })))
    .toThrow(/fixture abort during outbox insert/);
  expect(fullSnapshot(ledger)).toEqual(before);
});

test("rolls back when a trigger introduces a deferred foreign key violation", () => {
  const ledger = testLedger();
  populateLedger(ledger);
  const backup = exportLedgerJson(ledger, { exportedAt });
  const before = fullSnapshot(ledger);
  const transaction = ledger.raw.transaction;
  ledger.raw.transaction = (fn) => transaction(() => {
    ledger.raw.exec("PRAGMA defer_foreign_keys = ON");
    return fn();
  });
  ledger.raw.exec(`
    CREATE TEMP TRIGGER orphan_statement AFTER INSERT ON outbox
    BEGIN UPDATE statement_lines SET import_id = 7000; END;
  `);

  expect(() => importLedgerJson(ledger, backup)).toThrow(/SQLite foreign key check failed/);
  expect(fullSnapshot(ledger)).toEqual(before);
});

const header = "id,date,time,status,type,amount_cad,amount_cents,category,category_display,subcategory,merchant,note,account,to_account,source,line_items_count";

test("CSV preserves refund cents and escapes quotes, commas and embedded newlines", () => {
  const ledger = testLedger();
  renameCategory(ledger, { category: "Groceries", displayName: "纸鲸菜篮" });
  addTransaction(ledger, {
    ...purchase, time: "08:05", amountCents: -2345, merchant: '纸鲸,"市场"',
    note: "第一行\n第二行\r第三行\r\n第四行",
    lineItems: [{ name: "苹果退货", amountCents: -2345 }],
  });
  const row = '1,2400-02-29,08:05,confirmed,expense,-23.45,-2345,Groceries,纸鲸菜篮,,"纸鲸,""市场""","第一行\n第二行\r第三行\r\n第四行",,,manual,1';

  expect(exportTransactionsCsv(ledger)).toBe(`\uFEFF${header}\r\n${row}\r\n`);
  expect(exportTransactionsCsv(ledger, { includeBom: false })).toBe(`${header}\r\n${row}\r\n`);
});

test("CSV neutralizes formula prefixes in text including whitespace and controls", () => {
  const ledger = testLedger();
  const accountId = addAccount(ledger, { name: "@SUM", kind: "cash" }).id;
  const toAccountId = addAccount(ledger, { name: "  +123", kind: "cash" }).id;
  const { id } = addTransaction(ledger, {
    ...purchase, type: "transfer", accountId, toAccountId, category: "Internal Transfer",
    merchant: "=CMD()", note: "-1+1",
  });
  // Restore-style rows can contain user-supplied text in taxonomy keys and sources.
  ledger.raw.run("UPDATE categories SET name = '+123', display_name = '@SUM' WHERE name = 'Internal Transfer'");
  ledger.raw.run("UPDATE accounts SET name = ? WHERE id = ?", ["  +123", toAccountId]);
  ledger.raw.run("UPDATE transactions SET category = '+123', subcategory = ?, source = ? WHERE id = ?", [
    "\t文本", "\r文本", id,
  ]);
  const row = "1,2400-02-29,,confirmed,transfer,15.00,1500,'+123,'@SUM,'\t文本,'=CMD(),'-1+1,'@SUM,'  +123,\"'\r文本\",0";

  expect(exportTransactionsCsv(ledger, { includeBom: false })).toBe(`${header}\r\n${row}\r\n`);
});

test("CSV orders by day, time and ID and combines month and pending filters", () => {
  const ledger = testLedger();
  const add = (fields: Partial<Parameters<typeof addTransaction>[1]>) =>
    addTransaction(ledger, { ...purchase, ...fields }).id;
  const untimed = add({});
  const late = add({ time: "21:15" });
  const pending = add({ time: "21:15", status: "pending" });
  const earlier = add({ time: "09:30" });
  const nextMonth = add({ date: "2400-03-01" });
  const ids = (options?: Parameters<typeof exportTransactionsCsv>[1]) =>
    exportTransactionsCsv(ledger, options).trimEnd().split("\r\n").slice(1)
      .map((line) => Number(line.split(",")[0]));

  expect(ids()).toEqual([nextMonth, pending, late, earlier, untimed]);
  expect(ids({ month: "2400-02" })).toEqual([pending, late, earlier, untimed]);
  expect(ids({ includePending: false })).toEqual([nextMonth, late, earlier, untimed]);
  expect(ids({ month: "2400-02", includePending: false })).toEqual([late, earlier, untimed]);
  expect(exportTransactionsCsv(ledger, { month: "2400-01" })).toBe(`\uFEFF${header}\r\n`);
  for (const month of ["2400-2", "2400-00", "2400-13", "0000-02", "2400-02\n"]) {
    expect(() => exportTransactionsCsv(ledger, { month })).toThrow();
  }
});
