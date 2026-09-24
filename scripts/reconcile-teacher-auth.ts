import dotenv from 'dotenv';
dotenv.config();

import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { StaffModel } from '../server/models/Staff';
import { UserModel } from '../server/models/User';
import { sanitizeMongoUri } from '../server/db/mongo';

function normalizePhone(p?: string): string {
  if (!p) return '';
  const digits = String(p).replace(/\D/g, '');
  return digits.length > 10 ? digits.slice(-10) : digits;
}

async function reconcileTeacherAuth() {
  const mongoUri = sanitizeMongoUri(process.env.MONGODB_URI);
  if (!mongoUri) {
    console.error('No MONGODB_URI found');
    process.exit(1);
  }

  await mongoose.connect(mongoUri, { dbName: 'pds_school_erp' });
  console.log('Connected to MongoDB (pds_school_erp)');

  const staffDocs = await StaffModel.find().lean();
  console.log(`Found ${staffDocs.length} staff records in MongoDB`);

  for (const s of staffDocs) {
    const cleanEmpId = String(s.employeeId || '').trim().toUpperCase();
    const cleanEmail = s.email ? String(s.email).trim().toLowerCase() : undefined;
    const cleanPhone = s.phone ? normalizePhone(s.phone) : undefined;

    // Determine the authoritative initial password or existing password hash
    let passwordHash = s.passwordHash;
    if (!passwordHash || !passwordHash.startsWith('$2b$')) {
      if (s.initialPassword && typeof s.initialPassword === 'string') {
        passwordHash = bcrypt.hashSync(s.initialPassword.trim(), 10);
      } else {
        passwordHash = bcrypt.hashSync('admin123', 10);
      }
    }

    // Update StaffModel record
    await StaffModel.updateOne(
      { id: s.id },
      {
        $set: {
          employeeId: cleanEmpId,
          email: cleanEmail,
          phone: cleanPhone || s.phone,
          passwordHash: passwordHash,
          loginEnabled: s.loginEnabled !== false,
          accountStatus: s.accountStatus || 'ACTIVE',
          status: s.status || 'ACTIVE',
        },
      }
    );

    // Look for existing UserModel matching this staff member (specifically by employeeId or id, avoiding matching admin with shared email)
    const existingUser = await UserModel.findOne({
      $or: [
        { employeeId: cleanEmpId },
        { id: s.id },
        { id: `user-staff-${s.id}` },
        { username: cleanEmpId.toLowerCase() },
      ],
    });

    if (existingUser) {
      console.log(`Updating existing UserModel for ${cleanEmpId} (${s.name})`);
      await UserModel.updateOne(
        { _id: existingUser._id },
        {
          $set: {
            employeeId: cleanEmpId,
            username: cleanEmpId.toLowerCase(),
            name: s.name,
            email: cleanEmail || '',
            phone: cleanPhone || '',
            role: (s.systemRole || s.role || 'TEACHER') as any,
            userType: 'STAFF',
            passwordHash: passwordHash,
            status: 'ACTIVE',
            loginEnabled: true,
            failedLoginAttempts: 0,
            lockoutUntil: null,
          },
        }
      );
    } else {
      console.log(`Creating missing UserModel for ${cleanEmpId} (${s.name})`);
      await UserModel.create({
        id: `user-staff-${s.id}`,
        employeeId: cleanEmpId,
        username: cleanEmpId.toLowerCase(),
        name: s.name,
        email: cleanEmail || '',
        phone: cleanPhone || '',
        role: (s.systemRole || s.role || 'TEACHER') as any,
        userType: 'STAFF',
        passwordHash: passwordHash,
        status: 'ACTIVE',
        loginEnabled: true,
        failedLoginAttempts: 0,
        createdAt: new Date().toISOString(),
      });
    }
  }

  console.log('Reconciliation complete.');
  await mongoose.disconnect();
  process.exit(0);
}

reconcileTeacherAuth().catch((err) => {
  console.error('Error during reconciliation:', err);
  process.exit(1);
});
