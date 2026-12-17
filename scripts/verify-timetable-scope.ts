import { mongoService } from '../server/db/mongo.ts';

// Fake collection: supports deleteMany({id:{$in}}) and bulkWrite(updateOne upsert by id)
const rows: any[] = [];
const fake = {
  deleteMany: async (f: any) => { const ids = new Set(f?.id?.$in ?? []); for (let i = rows.length - 1; i >= 0; i--) if (ids.has(rows[i].id)) rows.splice(i, 1); },
  bulkWrite: async (ops: any[]) => { for (const o of ops) { const u = o.updateOne; const i = rows.findIndex((r) => r.id === u.filter.id); if (i >= 0) rows[i] = { ...rows[i], ...u.update.$set }; else rows.push({ ...u.update.$set }); } },
};
(mongoService as any).ensureConnected = async () => {};
(mongoService as any).isConnected = () => true;
(mongoService as any).db = { collection: () => fake };

const slot = (id: string, sec: string, period: number) => ({ id, classId: 'c1', section: sec, dayOfWeek: 'Monday', periodNumber: period });
rows.push(slot('a1', 'A', 1), slot('a2', 'A', 2), slot('b1', 'B', 1), slot('b2', 'B', 2), slot('b3', 'B', 3));

(async () => {
  // Save Section A: keep a1 (edited), drop a2, add a3
  const ok = await mongoService.applyTimetableChanges([slot('a1', 'A', 5), slot('a3', 'A', 3)], ['a2']);
  const b = rows.filter((r) => r.section === 'B').map((r) => r.id).sort();
  const a = rows.filter((r) => r.section === 'A').map((r) => `${r.id}:${r.periodNumber}`).sort();
  console.log('ok=', ok, '| A =', a.join(','), '| B =', b.join(','));
  if (!ok || b.join() !== 'b1,b2,b3' || a.join() !== 'a1:5,a3:3') { console.error('FAIL'); process.exit(1); }
  console.log('PASS: Section B untouched after saving Section A');
  process.exit(0);
})();
