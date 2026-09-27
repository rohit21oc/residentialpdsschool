import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { sanitizeMongoUri } from '../server/db/mongo.ts';
import { initialClasses, initialSubjects } from '../src/data/mockDatabase.ts';
import { SubjectModel } from '../server/models/Subject.ts';
import { ClassModel } from '../server/models/Class.ts';

dotenv.config();

async function run() {
  const rawUri = process.env.MONGODB_URI;
  if (!rawUri) {
    console.error('MONGODB_URI not found');
    process.exit(1);
  }

  const clean = sanitizeMongoUri(rawUri);
  console.log('[Script] Connecting to MongoDB Atlas...');
  await mongoose.connect(clean, { dbName: 'pds_school_erp' });
  console.log('[Script] Connected to MongoDB database:', mongoose.connection.name);

  // 1. Sync Classes
  console.log('[Script] Syncing classes...');
  for (const c of initialClasses) {
    const { _id, ...cleanDoc } = c as any;
    await ClassModel.updateOne(
      { id: cleanDoc.id },
      { $set: cleanDoc },
      { upsert: true }
    );
  }
  // Delete legacy temp classes (like c-1790262481702)
  const validClassIds = initialClasses.map((c) => c.id);
  await ClassModel.deleteMany({ id: { $nin: validClassIds } });
  const allDbClasses = await ClassModel.find().sort({ numericOrder: 1 }).lean();
  console.log(`[Script] Successfully stored ${allDbClasses.length} classes in MongoDB:`);
  allDbClasses.forEach((c) => {
    console.log(`  - [${c.numericOrder}] ${c.id}: ${c.name} (${c.status})`);
  });

  // 2. Sync Subjects
  console.log('[Script] Syncing official subjects...');
  // Delete all old/duplicate subjects
  await SubjectModel.deleteMany({});
  for (const s of initialSubjects) {
    const { _id, ...cleanDoc } = s as any;
    await SubjectModel.create(cleanDoc);
  }

  const allDbSubjects = await SubjectModel.find().lean();
  console.log(`[Script] Successfully stored ${allDbSubjects.length} official subjects in MongoDB:`);
  allDbSubjects.forEach((s) => {
    console.log(`  - [${s.code}] ${s.name} (${s.type}): Max ${s.maxMarks}, Theory ${s.theoryMarks}, Practical ${s.practicalMarks}, Pass ${s.passMarks}, Credits ${s.credits}, Classes: ${s.classIds?.length}`);
  });

  // Also sync to native MongoDB collection for mongoService
  const nativeDb = mongoose.connection.db;
  if (nativeDb) {
    const classesCol = nativeDb.collection('classes');
    await classesCol.deleteMany({});
    await classesCol.insertMany(initialClasses as any[]);

    const subjectsCol = nativeDb.collection('subjects');
    await subjectsCol.deleteMany({});
    await subjectsCol.insertMany(initialSubjects as any[]);
    console.log('[Script] Native collections "classes" and "subjects" synced.');
  }

  console.log('[Script] Migration complete!');
  process.exit(0);
}

run().catch((err) => {
  console.error('[Script] Error:', err);
  process.exit(1);
});
