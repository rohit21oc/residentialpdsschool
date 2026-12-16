# Final performance audit

Everything below was measured on a production-sized dataset (1,045 students, 150,000 attendance rows, 60,000 audit
entries, 20,000 exam marks) with the production bundle (`node dist/server.cjs`, `NODE_ENV=production`) against a real
MongoDB, using the MongoDB profiler and a Node CPU profile. Nothing here is estimated.

## What was checked and found already good

| Area | Check | Result |
|---|---|---|
| Web first load | initial scripts in `dist/index.html` | 83 KB + 67 KB gzipped (route-level code splitting works); the largest chunks (PDF worker, jsPDF, ID-card modal) are loaded only when used |
| Web login | which lists a signed-in staff account downloads | attendance / ledgers / marks are scoped or delta-synced (`since`), not downloaded in full at login |
| Backend read APIs | 99 parameterless `GET` endpoints timed | all under 150 ms except the intentionally unfiltered ones (below) |
| Homework | paginated list, summary, archive, indexes | `verify-homework-query` 20/20, `verify-homework-api` 61/61 |
| Startup | boot reads and writes | see `docs/STARTUP_PERFORMANCE.md` |

`GET /api/attendance` with no filter returns the whole collection (51 MB, 713 ms here). No web or Android screen calls
it that way for staff; it is kept because old clients and exports rely on it (API compatibility).

## Verified bottleneck fixed: attendance saves scanned the whole collection

Saving a class register issues one `updateOne({ studentId, date })` per student. The profiler showed every one of them
as a `COLLSCAN` over all attendance rows: 439 scans, **25.2 s** of database time in the audit workload. The indexes are
declared in the Mongoose schema, but `autoIndex` is off, so a database that was not built by an older release never had
them. They are now in the create-if-missing list in `server/db/queryIndexes.ts` (audit report item 6.8). The planner
skips an index when an equivalent one exists, never drops or rebuilds anything, and `syncIndexes()` / `dropIndex()` are
not used.

| | Before | After |
|---|---|---|
| Save a register of 40 students (150k rows) | 2,403 ms (3 runs: 2,439 / 2,430 / 2,397) | 71-74 ms |
| `attendance` full scans in the workload | 439 (25.2 s) | 0 |
| Class-register cleanup scans | 10 (0.9 s) | 0 |

Regression test: `npm run verify:attendance-save-perf` (fails on the old behaviour: 2,193 ms and `COLLSCAN`; passes
after: 74 ms and `IXSCAN`).

## Smaller, behaviour-preserving changes

- **Student JSON mirror:** `saveStudents` rewrote and pretty-printed the whole student list synchronously on every
  edit, even in production where the file is never read. It now uses the existing deferred writer (one write after a
  burst, skipped entirely when MongoDB is the store, still flushed on exit, same 2-space format). CPU self time over 20
  edits: `saveJsonData` 688 ms -> 87 ms.
- **Fee-engine date parsing:** `parseDateComponentsServer` is a pure function called for every student on every pass; it
  now caches results (same output). Self time over 20 edits: about 360-400 ms -> no longer in the top 14.
- Student-edit latency moved only from about 308-347 ms to 252-303 ms across runs (run-to-run noise is about +/-30 ms), so
  treat that as a modest CPU saving, not a headline gain. The remaining cost is the per-save change detection
  (`upsertChangedRecords`, about 22 ms) and the fee engine pass that runs after each edit.

## Open items (found, deliberately not changed)

1. **`audit_logs.id` has no index on a database not built by an older release** (47-50 scans, 4.2-4.5 s over the
   workload, about 90 ms each, in the background). The schema declares it **unique**, and the index audit keeps unique
   indexes out of the automatic list because they need a duplicate check first. To do it by hand:
   ```js
   db.audit_logs.aggregate([{ $group: { _id: '$id', n: { $sum: 1 } } }, { $match: { n: { $gt: 1 } } }, { $limit: 5 }])
   // no rows? then:  db.audit_logs.createIndex({ id: 1 }, { unique: true })
   ```
2. **Android: changing a student's status fails.** `StudentProfileView.tsx` calls `apiService.setStudentStatus(id,
   status)` but the server's status rules require a `reason`, and the TypeScript signature already asks for three
   arguments (`npm run mobile:lint` reports this one error on `main`). Fixing it needs a reason prompt in the app, which is
   a product decision, so it was not changed here.
3. `scripts/verify-fee-engine-perf.ts` ("save still wrote the file despite the bad listener") and one check in
   `scripts/verify-homework-perf.mjs` ("server sees the seeded homework") fail identically on unmodified `main`.
4. `npm run mobile:test` is an integration test that needs a reachable school server and credentials; it was not run.
5. Attendance, fee ledgers and exam marks are still held fully in memory by design (about 110 call sites for
   attendance). Moving them to on-demand loading would be its own project.
