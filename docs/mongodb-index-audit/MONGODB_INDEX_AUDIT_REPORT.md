# Residential PDS School ERP: MongoDB Index Audit (read-only)

Repo: `rohit21oc/residentialpdsschool`, branch `main`. Nothing in the repo was changed. No index was created, dropped or modified. `syncIndexes()` was not used. No credentials were read, printed or stored.

## 1. Can production indexes be verified from here? NO

| Check | Result |
|---|---|
| `MONGODB_URI` available to this session | **No** (not set; no `.env` in the repo, only `.env.example`) |
| Network path to Atlas | **No** (`cloud.mongodb.com` does not resolve from this sandbox) |
| Live index list, `$indexStats`, collection sizes, duplicate-value checks | **Not possible from here** |

So I **cannot say which indexes exist in Atlas**, and I am not assuming any are missing. Everything below is split into:

- **Verified from code**: what the schemas declare, what the app explicitly builds, which queries use Mongo.
- **Not verified (needs Atlas)**: what is actually present, and whether data has duplicates.

To close the gap I prepared a **read-only script** (section 8) that you run yourself with your own `MONGODB_URI`. I tested its logic offline (comparison unit test passes, a dry run without a URI contacts nothing, and a grep confirms no write/index-changing call exists in it).

## 2. How indexes get into the database (verified from code)

`autoIndex: false` is set on both Mongoose connections (`persistentStorage.ts` lines 227 and 2666), so the app never builds schema indexes by itself. Only these builders exist:

| Where | What it builds |
|---|---|
| `server/db/mongo.ts` 171-189 (runs on every connect, errors only logged) | `students`: `{id}` unique+sparse, `{admissionNumber}` unique+sparse, `{classId,section,rollNumber}`. `users`: `{email}`, `{role}`. `file_metadata`: `{fileKey}` unique, `{folder}`, `{associatedEntity.id}`. `study_materials`: `{id}` unique, `{fileKey}`. `file_binaries`: `{fileKey}` unique |
| `server/db/userIndexes.ts` (runs on every connect) | `users.username_1` as a **partial unique** index. If an old non-partial `username_1` exists it **drops and recreates it** (existing app behaviour, worth knowing) |
| `persistentStorage.ts` 3235-3246 `ensureOnlinePaymentIndexes` | `payment_orders` and `payment_webhook_events` (all schema indexes via `createIndexes()`), plus `fee_payments.merchantOrderId` partial unique `uniq_merchant_order` |

That is roughly 20 indexes. The Mongoose schemas declare **291 index specs across 51 collections** (full dump: `schema-indexes.json`, produced offline by loading the models and calling `schema.indexes()`, no connection).

**Important caveat: the other schema indexes may still exist.** `scripts/migrate-json-to-mongodb.ts` (line 80) connects with Mongoose **without** `autoIndex:false`. Mongoose's default is `autoIndex: true`, so if that migration (or `reconcile-teacher-auth.ts`, `verify-teacher-portal-suite.ts`) was ever run against the production database, Mongoose would have built the schema indexes then. So the honest status is: **unknown until you run the script**. My earlier audit statement "probably not built" should be read as "not guaranteed by the application".

## 3. Queries that actually reach MongoDB (what indexes must serve)

Most `GET` routes are answered from server memory. Mongo is queried at startup (full `find()` of each collection), for writes, and for the paths below. These are the ones where a missing index would cost real time:

| Path | Query shape | Fields needing an index |
|---|---|---|
| Every write/upsert (`bulkWrite`/`updateOne`) | `{ id: ... }` | `id` on **every** collection (declared unique in each schema; explicitly built only for `students`, `study_materials`) |
| Staff/admin login (`server.ts` 3195-3209) | `users.find({ $or: [username, email, employeeId(x3), id, phone], userType in [ADMIN,STAFF] })` | `username` (built, partial unique), `email` (built), `employeeId`, `id`, `phone` on `users` |
| Parent login (`server.ts` 2882, 2896) | `users.findOne({$or:[phone, username, id], userType:'PARENT'})` and `students.find({$or:[parentPhone, fatherMobile, motherMobile, guardianMobile, mobile, plus the same five as `cleanPhone$` regex]})` | `parentPhone`, `mobile` are declared; **`fatherMobile`, `motherMobile`, `guardianMobile` have no index declared anywhere**. The `$` end-anchored regex branches can **never** use an index. In a `$or`, one unindexed branch makes MongoDB scan the whole collection, so this query scans `students` on every parent login regardless of the other indexes |
| Student login / forgot password (`server.ts` 2713, 4558-4571) | `students.findOne({$or:[admissionNumber, registrationNumber, email, id]})` | `admissionNumber`, `registrationNumber`, `email`, `id` (only `id`, `admissionNumber` explicitly built) |
| Password reset (`server.ts` 970, 1088) | `$or` on `passwordResetToken` / `passwordResetTokenHash` in `users` and `students` | **No index declared** (rare path, one scan per reset click) |
| Audit page (`persistentStorage.ts` 2333) | `countDocuments(filter)` + `find(filter).sort(timestamp)` with `entity`, `action`, `$or[role,userRole]`, `timestamp` range, 5-field regex search | `timestamp`, `entity+action` (declared, explicit build: none) |
| Audit archive (`auditArchiveRoutes.ts` 101-118) | month range on `timestamp`, `findOne().sort(timestamp)` | `timestamp` |
| Attendance background sync every 15 s (`server.ts` ~14815) | `find({updatedAt:{$gt}}).sort(updatedAt).limit(20000)` | `attendance.updatedAt` (declared, no explicit build) |
| Roll-number features (new) | `students` by `classId` | covered by `{classId,section,rollNumber}` (built) |
| SMS | `findOne({idempotencyKey})`, `countDocuments({date,status})` | `idempotencyKey` (declared), `date+status` (declared as two singles) |
| Payments | `orderId`, `merchantOrderId`, `eventId`, webhook sort by `receivedAt` (limit 20000) | built by `ensureOnlinePaymentIndexes`; `receivedAt` is not declared |

## 4. Existing indexes

**Verified explicitly created by app code** (see section 2): the ~20 above.
**Present in Atlas right now: unknown.** Run the script; it prints, per collection, present / MISSING / OPTIONS DIFFER / EXTRA plus `$indexStats` usage counters.

Per-collection declared lists are in `schema-indexes.json` (for example `students` 15 declared, `notices` 20, `sms_logs` 18, `audit_logs` 12, `attendance` 10, `users` 11).

## 5. Issues found in the declarations (verified from code)

### 5.1 Real problems

1. **Option conflicts between the native builders and the schemas.**
   - `students.id`: native builds `unique + sparse`; schema declares `unique` (not sparse). Same for `students.admissionNumber`.
   - Same key with different options cannot coexist (same default name). Whichever is built first wins and the other fails with an options-conflict error, which `mongo.ts` swallows as a "non-critical" warning. Today only the native builders run, so production most likely has the sparse versions. If anyone ever runs `syncIndexes()` or a migration with `autoIndex` on, Mongoose will try to reconcile this. **That is a reason not to run `syncIndexes()` on this database.**
2. **`fee_payments.receiptNumber` is declared twice with different options** (unique at field level, plain in `FeePaymentSchema.index`). Same key, two option sets: a conflict, not a harmless duplicate. Keep the unique one only.
3. **Possible database-name mismatch (verify).** Mongoose always uses database `pds_school_erp`. The native driver in `mongo.ts` uses the database name **from the URI** if present and not `test`, otherwise `pds_school_erp` (lines 142-146). If your URI names a different database, the native `createIndex` calls (students, users, files) land in a different database than the one Mongoose actually reads and writes. Check that the URI database name is `pds_school_erp` or absent.
4. **Parent-login student query cannot be fully indexed** (see section 3): `fatherMobile`, `motherMobile`, `guardianMobile` are undeclared and the suffix regex is unindexable. This is the single most likely real slow query in the database layer.
5. **Unique indexes that are not sparse/partial** (null-collision risk when built on data that lacks the field): `sms_logs.idempotencyKey`, `staff.employeeId`, `students.admissionNumber` (schema version), `transport_vehicles.vehicleNumber`, `staff_payroll (staffId,payrollMonth)` and `(employeeId,payrollMonth)`, `fee_payments.receiptNumber`. If more than one document lacks the field, a non-sparse unique index fails to build (or, if it exists, blocks inserts with `E11000 ... null`). `userIndexes.ts` documents exactly this failure for `users.username`.

### 5.2 Duplicate declarations (harmless, safe to remove from schemas later)

| Collection | Duplicate |
|---|---|
| `notices` | `{expiryDate}` declared twice (field-level and explicit) |
| `sms_logs` | `{idempotencyKey}` unique declared twice |
| `audit_logs` | `{timestamp:1}` and `{timestamp:-1}`: one index serves both directions |

### 5.3 Redundant by prefix (the compound index already serves the single-field query)

| Collection | Redundant single | Covered by |
|---|---|---|
| attendance | `classId`, `studentId` | `{classId,section,date}`, `{studentId,date}` |
| audit_logs | `userId`, `entity` | `{userId,timestamp:-1}`, `{entity,action}` |
| students | `classId`, `academicSession` | `{classId,section,rollNumber}`, `{academicSession,status}` |
| fee_ledgers / fee_payments | `studentId` | `{studentId,academicSession}`, `{studentId,paymentDate}` |
| exam_marks | `examId` | `{examId,studentId,subjectId}` |
| homework | `classId` | `hw_scope_assigned` |
| notices | `noticeType`, `targetAudience`, `status` | the three compounds |
| sms_logs | `sentAt`, `triggerType`, `recipientPhone`, `studentId` | the four compounds |
| staff_payroll, staff_attendance, timetable, users, student_enrollments, parent_messages, holidays, payment_orders, hostel_* (5) | the leading single | the compounds listed in `schema-indexes.json` |

About 40 single-field indexes are prefix-covered. Each extra index costs RAM and slows every write; the exact number to drop should come from `$indexStats` (an index with zero ops over a long window is the safe signal), not from this static list alone.

### 5.4 Likely unnecessary because the app reads from memory

`notices`, `sms_logs`, `homework`, `timetable`, `classes`, `subjects`, `exams`, `staff_*`, `hostel_*`, `transport_*`, website collections are bulk-loaded at startup and filtered in RAM. Their many low-selectivity single-field indexes (`status`, `isSeen`, `isPublic`, `priority`, `type`, `section`, `paymentMode`...) serve no read path in the current architecture. `notices` has 20 and `sms_logs` 18 declared. These are candidates to retire later, **only after** `$indexStats` confirms zero use.

## 6. Missing indexes (relative to the actual queries, verified from code)

These are recommendations based on query shapes. Whether the **declared** ones already exist in Atlas is not verified.

1. `users`: `{id}` unique, `{employeeId}`, `{phone}` (staff login `$or`; declared in the schema, not explicitly built). Check they exist.
2. `students`: `{parentPhone}`, `{mobile}` exist only in the schema. **No declaration at all** for `fatherMobile`, `motherMobile`, `guardianMobile` (needed by the parent-login `$or`); the regex branches stay unindexable.
3. `students`: `{registrationNumber}` (login/reset lookups; declared unique+sparse, not explicitly built), `{email}` sparse.
4. `audit_logs`: `{timestamp:-1}` plus `{id}` unique, `{entity,action}`.
5. `attendance`: `{updatedAt}` (the 15 s sync) and `{id}` unique.
6. `payment_webhook_events`: `{receivedAt:-1}` (sorted with limit 20000; not declared).
7. `users` and `students`: `passwordResetToken(Hash)`: low priority, rare path.
8. `attendance`: `{studentId,date}` and `{classId,section,date}` (verified with the MongoDB profiler in the final performance audit: saving a class register ran one `{studentId,date}` lookup per student as a **full collection scan**: 439 scans, 25 s of database time on 150,000 rows). Both are declared in the schema, but `autoIndex` is off, so a database not built by an older release never had them. They are now in the create-if-missing list (skipped when an equivalent index exists). `audit_logs` `{id}` showed the same scan (47 scans, 4 s on 60,000 rows) but stays out of the list on purpose: it is declared **unique**, which needs the duplicate check first (item 4).

## 7. Safe recommendations (nothing below was executed)

**Rules:** build in the background on Atlas (`createIndexes` builds are online on 4.2+), one collection at a time, off-peak; take a backup first; never `syncIndexes()`.

1. **Run the read-only script first** and send me the output (it hides all values). Everything else depends on it.
2. **Fix the parent-login query, not just the indexes.** Normalise parent phones into one indexed array field (for example `parentPhones: [..]`) or query only exact `parentPhone`, and stop using `phone$` regex in the login path. Index-only fixes cannot make that `$or` fast.
3. **Add a startup `ensureIndexes()` routine in the same style as `ensureOnlinePaymentIndexes`** (log and skip on error, never drop, never touch data), covering the missing indexes in section 6. Use explicit names and the **same options as the native builders** (sparse where already sparse) so there is no conflict.
4. **Unique indexes only after the duplicate check is clean.** The script reports duplicates and documents without a value, per candidate key. Recommended order of safety: `id` fields (very likely clean) before business keys (`receiptNumber`, `employeeId`, `idempotencyKey`, `vehicleNumber`), and make non-sparse uniques **partial** (`partialFilterExpression: {field: {$type:'string'}}`) as `userIndexes.ts` already does for `username`.
5. **Roll numbers:** a unique index on `(classId, section, academicSession, rollNumber)` restricted to occupying statuses is possible as a *partial* index, but only after the script shows zero duplicate roll groups. The Reorganize tool from the earlier task is the way to clean duplicates first. Not recommended before that.
6. **Remove redundant/duplicate declarations from the schemas in a later change** (sections 5.2, 5.3). Dropping indexes in Atlas should be a separate step, one at a time, only for indexes with zero `$indexStats` use over 30+ days (hide first with `hideIndex` on a supported tier, if available, so it can be reverted instantly).
7. **Resolve the sparse/non-sparse and `receiptNumber` conflicts in code** so a future migration cannot hit an options-conflict error (update the schemas to match what production actually has).
8. **Check the database name** (section 5.1 item 3).

## 8. What to run, and what the output tells you

Files delivered next to this report:

- `audit-indexes-readonly.mjs`: read-only audit (listCollections, indexes, estimatedDocumentCount, `$indexStats`, `$group` aggregations for duplicates).
- `schema-indexes.json`: the 291 declared index specs, generated offline from the repo's models.

```bash
# from the repository root, with both files copied there (so `mongodb` resolves)
# PowerShell:   $env:MONGODB_URI="<atlas uri>"; node audit-indexes-readonly.mjs > index-audit-output.txt
# bash:         MONGODB_URI="<atlas uri>" node audit-indexes-readonly.mjs > index-audit-output.txt
```

Safety properties: it uses `readPreference: secondaryPreferred`, never prints the URI (error messages are scrubbed), prints only duplicate **counts** (not student/staff values), applies `maxTimeMS` to every aggregation, and contains no call that creates, drops or changes anything. Duplicate aggregations scan whole collections, so run it off-peak or against a restored backup.

Reading the output:
- `MISSING` = declared in a schema but absent in Atlas: candidates for step 3 above.
- `OPTIONS DIFFER` = same key, different unique/sparse/partial: review before touching.
- `EXTRA` = present in Atlas but not declared (for example indexes created by hand in the Atlas UI): keep until understood.
- `usage N ops since DATE` = real use of each index; `0` over a long window marks a drop candidate.
- Duplicate section: `no duplicates` means a unique index on that key is safe to build; any `DUPLICATES groups=...` means **do not** build it until the data is cleaned.

## 9. Limits of this audit

- No live database access: presence/absence of every index, collection sizes, and duplicate data are **unverified**.
- Seed files in the repo `data/` folder are small test data and were not used as evidence about production.
- The query inventory covers Mongoose/native calls found by search (214 call sites); a few dynamically built filters may use fields not listed.
- Recommendations are based on query shapes, not measured timings.
