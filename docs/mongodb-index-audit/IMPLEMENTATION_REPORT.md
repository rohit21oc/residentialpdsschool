# MongoDB index optimization: implementation report

Based on `MONGODB_INDEX_AUDIT_REPORT.md`, `schema-indexes.json` and `audit-indexes-readonly.mjs` in this folder.
**Production indexes were not inspected** (the audit had no Atlas access and its script output was not available), so
nothing here assumes which indexes exist in Atlas. Nothing here drops, rebuilds or syncs an index.

## 1. Schema declarations fixed (declaration-only: `autoIndex: false`, so no index in Atlas changes)

| Model | Problem (audit ref) | Change |
|---|---|---|
| `FeePayment` | `receiptNumber` declared unique and again plain (5.1.2) | removed the plain one |
| `Notice` | `expiryDate` declared twice (5.2) | removed the duplicate |
| `SmsLog` | `idempotencyKey` unique declared twice (5.2) | removed the duplicate |
| `AuditLog` | `timestamp` declared ascending and descending (5.2) | kept `{ timestamp: -1 }` only |
| `Student` | `id`, `admissionNumber`: schema `unique`, startup builder `unique + sparse` (5.1.1) | schema now `unique + sparse` like the builder |
| `User` | `username`: schema plain, `userIndexes.ts` builds a partial unique index (audit section 2) | schema now declares the same partial unique index |

## 2. Query indexes added (audit section 6)

Built by `server/db/queryIndexes.ts` at startup, in the background, through the Mongoose connection (so they land in the
database the app really uses, see audit 5.1.3). Create-only, plain (non-unique) indexes, default names:

- 6.1 `users`: `employeeId`, `phone`
- 6.2 `students`: `parentPhone`, `mobile`, `fatherMobile`, `motherMobile`, `guardianMobile`
- 6.3 `students`: `email` (sparse)
- 6.4 `audit_logs`: `{ timestamp: -1 }`, `{ entity: 1, action: 1 }`
- 6.5 `attendance`: `{ updatedAt: 1 }`
- 6.6 `payment_webhook_events`: `{ receivedAt: -1 }` (declared in the schema; built by the existing `ensureOnlinePaymentIndexes()`)
- 6.7 `users`, `students`: `passwordResetToken`, `passwordResetTokenHash` (sparse)

Before each index it reads the existing ones and **skips** it if the same fields are already indexed (either direction,
any options, any name), on a name clash, or on any error. Set `DISABLE_QUERY_INDEX_SETUP=true` to switch it off.

## 3. Deliberately not done

- **Unique indexes** (`users.id`, `students.registrationNumber`, `audit_logs.id`, `attendance.id`, ...): the audit requires a clean duplicate check on real data first (7.4). Run `audit-indexes-readonly.mjs` and decide from its output.
- **Removing redundant / unused indexes** (5.3, 5.4): the audit says to do this separately and only from `$indexStats`. No schema index was removed except the exact duplicates in section 1.
- **Parent-login query**: the `$or` also has end-anchored regex branches that no index can serve (5.1.4); fixing that needs a query change (audit 7.2), not an index.
- **`userIndexes.ts`** still contains its existing one-time `dropIndex('username_1')` (replaces an old non-partial index). It was there before this change and is left as is; the test pins it so no second one can appear.
- `scripts/migrate-json-to-mongodb.ts` and two other scripts connect with Mongoose's default `autoIndex: true` (audit section 2). Not changed here; do not run them against production.

## 4. Tests

`npm run verify:mongodb-indexes` (87 checks, no database needed): no duplicate or conflicting declarations in any schema;
schemas match the startup builders; every new index is declared, plain and traceable to an audit section; the planner never
creates over an existing index; a recording fake collection proves only `createIndex` is ever called and a second run
changes nothing; source scan for `syncIndexes`, `dropIndexes`, `cleanIndexes`, `autoIndex: true`. With
`MONGODB_TEST_URI` set to a throw-away MongoDB it also runs the same safety checks against a real server.
