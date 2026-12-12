# Startup and memory behaviour

How the server loads data at startup, what it keeps in memory, and what it writes back. Everything here was
measured with the MongoDB profiler against a production-sized dataset (1,045 students, 150k attendance records,
60k audit entries, 20k exam marks), not estimated.

## What the server does at startup

1. Connects to MongoDB (Mongoose pool max 20 / min 2, plus the native driver pool in `server/db/mongo.ts`).
   Mongoose runs with `autoIndex: false`; indexes are never created, synced or dropped at startup.
2. Loads every collection in parallel into in-memory arrays (`server.ts`, the `Promise.all` in `startServer`).
   MongoDB is the source of truth; memory is a read cache kept current by writes (and, for attendance, a 15 s
   incremental sync). If a collection is empty in MongoDB, the `data/*.json` fallback is used and saved, which is
   how a fresh database is seeded.
3. Runs normalisation / reconciliation (students, hostels, staff <-> users) and saves what changed.
4. Starts listening, then the fee engine (8 s later) and the periodic jobs.

## What changed

| Area | Before | After |
|---|---|---|
| Audit logs in memory | every entry ever written | newest `AUDIT_MEMORY_WINDOW` (default 2000, min 200) when MongoDB is the store |
| Unpaginated `GET /api/audit-logs` | scanned the in-memory array | memory when it already holds the answer, otherwise MongoDB (same filters as the paginated list) |
| Startup saves | students, hostels, rooms, allocations rewritten every boot | written only if startup changed them, and only when the data was loaded from MongoDB |
| Per-record change detection (`students`, `feeLedgers`) | snapshot empty after a restart, so the first save re-sent every record | snapshot primed when MongoDB data is loaded |
| Attendance load | raw result array plus a cleaned copy held at once | streamed in batches of 5000 with `_id` / `__v` projected out by MongoDB |

Audit history is never deleted by any of this; only the in-memory copy is bounded. With no `MONGODB_URI` (local
development) nothing is trimmed, because the JSON file is the store.

## Measured result (same dataset, steady state, production bundle `node dist/server.cjs`)

| | Before | After |
|---|---|---|
| Ready to answer requests | 3.8 s | 2.9 s |
| Data pulled from MongoDB at boot | 82 MB | 63 MB (audit logs 23 MB -> 0.7 MB) |
| Process memory after boot | 696 MB | 428 MB |
| Process memory once settled | 373 MB | 320 MB |
| Database operations at boot | 1,550 | 519 |
| Student writes at boot | 1,045 | 0 |
| Hostel / room / allocation writes at boot (seed data) | 199 / 9 / 2 | 0 |

Idle database traffic with no users was already negligible (6 operations in 40 s). On the synthetic 1,045-student
dataset a few hundred hostel-allocation writes remain because the cloned test students share hostel beds, so the
reconciliation changes them on every start; the unmodified seed data shows none.

## Deliberately not changed

- **Attendance, fee ledgers and exam marks stay fully in memory.** Reads of attendance never touch MongoDB by design
  and the arrays are used at about 110 call sites. Attendance is now the largest remaining memory cost; moving it to
  on-demand loading needs its own plan and tests.
- **Staff <-> user reconcile at startup** still issues about two small writes per staff member. It is part of the
  authentication model, and skipping it safely needs the raw stored document, so the risk outweighs the gain.
- **Connection pools and keep-alives** are already bounded and cost nothing measurable.
- **Indexes** are untouched.

## Verifying

```
AUDIT_MEMORY_WINDOW=300 npm run dev      # a small window exercises the MongoDB fallback paths
npm run verify:startup-memory            # needs more audit entries than the window
```

To measure startup writes yourself, enable the MongoDB profiler (`db.setProfilingLevel(2)`) before a restart and
group `system.profile` by namespace and operation. Use a large capped `system.profile` collection, the default
1 MB one evicts most of a startup.
