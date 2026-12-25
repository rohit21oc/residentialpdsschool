/**
 * Switches "Exam Fee" on in the Student Profile of every ACTIVE student of the current academic
 * session (all active classes and sections) where it is off. Creates no bills.
 *
 *   npm run exam-fee:enable                              # dry run: lists what would change
 *   npm run exam-fee:enable -- --apply                   # saves (a backup is written first)
 *   npm run exam-fee:enable -- --restore <backup> --apply  # puts the saved fee profiles back
 *
 * Stop the ERP server before --apply and start it again afterwards (it keeps students in memory
 * and would write the old values back).
 */
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { MongoClient, Db } from 'mongodb';
import { planExamFeeEnable } from '../server/services/examFeeEnable';

const args = process.argv.slice(2);
const apply = args.includes('--apply');
const restoreFile = args.includes('--restore') ? args[args.indexOf('--restore') + 1] : '';
const dataDir = path.join(process.cwd(), 'data');

const readJson = (file: string, fallback: any): any => {
  const full = path.join(dataDir, file);
  return fs.existsSync(full) ? JSON.parse(fs.readFileSync(full, 'utf8')) : fallback;
};

async function serverIsRunning(): Promise<boolean> {
  try {
    const res = await fetch(`http://127.0.0.1:${process.env.PORT || '3000'}/api/health`, { signal: AbortSignal.timeout(2000) });
    return res.ok;
  } catch {
    return false;
  }
}

/** Writes each student's feeProfile to MongoDB and to the data/students.json fallback copy. */
async function save(db: Db | null, rows: { id: string; feeProfile: any }[], now: string): Promise<void> {
  if (db && rows.length) {
    await db.collection('students').bulkWrite(
      rows.map((r) => ({ updateOne: { filter: { id: r.id }, update: { $set: { feeProfile: r.feeProfile, updatedAt: now } } } })),
    );
  }
  const local: any[] = readJson('students.json', []);
  const byId = new Map(rows.map((r) => [r.id, r.feeProfile]));
  let touched = false;
  for (const s of local) {
    if (!byId.has(s.id)) continue;
    s.feeProfile = byId.get(s.id);
    s.updatedAt = now;
    touched = true;
  }
  if (touched) fs.writeFileSync(path.join(dataDir, 'students.json'), JSON.stringify(local, null, 2));
}

async function main() {
  if (apply && (await serverIsRunning())) {
    throw new Error('The ERP server is running. Stop it first (pkill -f "dist/server.cjs"), run --apply, then start it again.');
  }
  const uri = String(process.env.MONGODB_URI || '').trim().replace(/^['"]|['"]$/g, '');
  const client = uri ? new MongoClient(uri, { serverSelectionTimeoutMS: 15000 }) : null;
  if (client) await client.connect();
  try {
    const named = client?.options.dbName;
    const db = client ? client.db(named && named !== 'test' ? named : 'pds_school_erp') : null;
    console.log(`${apply ? 'APPLY' : 'DRY RUN'} on ${db ? `database "${db.databaseName}"` : 'local data/*.json (MONGODB_URI is not set)'}`);
    const now = new Date().toISOString();

    if (restoreFile) {
      const rows = JSON.parse(fs.readFileSync(restoreFile, 'utf8'));
      console.log(`${rows.length} fee profile(s) in the backup.`);
      if (apply) await save(db, rows, now);
      console.log(apply ? 'Restored. Now start the ERP server again.' : 'Dry run only, nothing was changed.');
      return;
    }

    const students: any[] = db ? await db.collection('students').find({}).toArray() : readJson('students.json', []);
    const classes: any[] = db ? await db.collection('classes').find({}).toArray() : readJson('classes.json', []);
    const settings: any = db ? await db.collection('school_settings').findOne({ singleSchool: true }) : readJson('schoolSettings.json', null);
    const session = String(settings?.currentAcademicSession || '').trim();
    if (!session) throw new Error('The current academic session is not set in School Settings. Nothing was changed.');

    const plan = planExamFeeEnable(students, classes, session, now);
    const label = (s: any) => `${s.admissionNumber || s.id}  ${s.name}  (${s.className || ''} ${s.section || ''})`;
    console.log(`Current academic session: ${session}`);
    for (const c of plan.changes) console.log(`ENABLE  ${label(c.student)}`);
    for (const s of plan.skipped) console.log(`SKIP    ${label(s.student)} - ${s.reason}`);
    console.log(`Students: ${students.length}. To enable: ${plan.changes.length}. Not switched off: ${plan.alreadyOn}. Off but skipped: ${plan.skipped.length}.`);

    if (!apply) {
      console.log('Dry run only, nothing was changed. Run again with --apply to save.');
      return;
    }
    if (!plan.changes.length) return;
    const dir = path.join(dataDir, 'archives');
    fs.mkdirSync(dir, { recursive: true });
    const backup = path.join(dir, `exam-fee-backup-${now.replace(/[:.]/g, '-')}.json`);
    fs.writeFileSync(backup, JSON.stringify(plan.changes.map((c) => ({ id: c.student.id, feeProfile: c.student.feeProfile })), null, 2));
    console.log(`Backup: ${backup}`);
    await save(db, plan.changes.map((c) => ({ id: c.student.id, feeProfile: c.feeProfile })), now);
    console.log(`Enabled Exam Fee for ${plan.changes.length} student(s). Now start the ERP server again.`);
  } finally {
    await client?.close();
  }
}

main().catch((err) => {
  console.error(err?.message || err);
  process.exit(1);
});
