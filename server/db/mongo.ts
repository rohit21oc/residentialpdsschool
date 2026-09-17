import { MongoClient, Db, Collection, Binary } from 'mongodb';
import {
  Student,
  UserWithAuth,
  R2FileMetadata,
  SchoolSettings,
  StudyMaterial,
  TeacherStaff,
  AcademicClass,
  Subject,
  TimetableSlot,
  TimetablePeriodConfig,
  AttendanceRecord,
  StaffAttendanceRecord,
  FeeStructure,
  FeePayment,
  Exam,
  ExamMark,
  Notice,
  Homework,
  Hostel,
  HostelRoom,
  TransportVehicle,
  TransportRoute,
  AuditLog,
} from '../../src/types/index.ts';

export interface MongoConnectionStatus {
  configured: boolean;
  connected: boolean;
  databaseName?: string;
  error?: string;
  lastAttemptAt: string;
  activeStorage: 'MONGODB' | 'IN_MEMORY_FALLBACK';
  architecture: 'SINGLE_SCHOOL_CENTRAL_DB';
}

/**
 * Sanitizes and normalizes a MongoDB URI string.
 * Trims extraneous outer quotes, whitespace, and decodes/trims accidental trailing
 * or leading spaces in username or password (e.g. "user%20:pass@...").
 */
export function sanitizeMongoUri(rawUri?: string): string {
  if (!rawUri || !rawUri.trim()) return '';
  let uri = rawUri.trim();

  // Strip surrounding quotes if present
  if (
    (uri.startsWith('"') && uri.endsWith('"')) ||
    (uri.startsWith("'") && uri.endsWith("'"))
  ) {
    uri = uri.slice(1, -1).trim();
  }

  try {
    const parsed = new URL(uri);
    if (parsed.username) {
      const decodedUser = decodeURIComponent(parsed.username).trim();
      parsed.username = encodeURIComponent(decodedUser);
    }
    if (parsed.password) {
      const decodedPass = decodeURIComponent(parsed.password).trim();
      parsed.password = encodeURIComponent(decodedPass);
    }
    return parsed.toString();
  } catch {
    // Regex fallback if URL parsing fails on custom protocol
    return uri.replace(
      /^(mongodb(?:\+srv)?:\/\/)([^:]+):([^@]+)@/i,
      (_, proto, user, pass) => {
        const cleanUser = encodeURIComponent(decodeURIComponent(user).trim());
        const cleanPass = encodeURIComponent(decodeURIComponent(pass).trim());
        return `${proto}${cleanUser}:${cleanPass}@`;
      }
    );
  }
}

class MongoService {
  private client: MongoClient | null = null;
  private db: Db | null = null;
  private status: MongoConnectionStatus = {
    configured: false,
    connected: false,
    lastAttemptAt: new Date().toISOString(),
    activeStorage: 'IN_MEMORY_FALLBACK',
    architecture: 'SINGLE_SCHOOL_CENTRAL_DB',
  };

  constructor() {
    this.init();
  }

  public async init(): Promise<MongoConnectionStatus> {
    const rawUri = process.env.MONGODB_URI;
    this.status.lastAttemptAt = new Date().toISOString();

    const sanitizedUri = sanitizeMongoUri(rawUri);

    if (!sanitizedUri) {
      this.status.configured = false;
      this.status.connected = false;
      this.status.error = 'MONGODB_URI environment variable is not defined';
      this.status.activeStorage = 'IN_MEMORY_FALLBACK';
      console.warn('[MongoDB] MONGODB_URI is not set. Operating in IN_MEMORY_FALLBACK mode for single school campus.');
      return this.status;
    }

    this.status.configured = true;

    try {
      console.log('[MongoDB] Connecting to centralized school database...');
      this.client = new MongoClient(sanitizedUri, {
        serverSelectionTimeoutMS: 5000,
        connectTimeoutMS: 5000,
      });

      await this.client.connect();
      const parsedDbName =
        this.client.options.dbName && this.client.options.dbName !== 'test'
          ? this.client.options.dbName
          : 'pds_school_erp';
      this.db = this.client.db(parsedDbName);

      this.status.connected = true;
      this.status.databaseName = parsedDbName;
      this.status.error = undefined;
      this.status.activeStorage = 'MONGODB';

      // Ensure single-school database indexes
      try {
        const collection = this.db.collection('students');
        await collection.createIndex({ admissionNumber: 1 }, { unique: true, sparse: true });
        await collection.createIndex({ classId: 1, section: 1, rollNumber: 1 });

        // Ensure user directory & auth indexes
        const usersCollection = this.db.collection('users');
        await usersCollection.createIndex({ username: 1 }, { unique: true });
        await usersCollection.createIndex({ email: 1 });
        await usersCollection.createIndex({ role: 1 });
        // Ensure file metadata indexes
        const filesCollection = this.db.collection('file_metadata');
        await filesCollection.createIndex({ fileKey: 1 }, { unique: true });
        await filesCollection.createIndex({ folder: 1 });
        await filesCollection.createIndex({ 'associatedEntity.id': 1 });

        // Ensure study materials indexes
        const studyMaterialsCollection = this.db.collection('study_materials');
        await studyMaterialsCollection.createIndex({ id: 1 }, { unique: true });
        await studyMaterialsCollection.createIndex({ fileKey: 1 });

        // Ensure binary cache indexes
        const binariesCollection = this.db.collection('file_binaries');
        await binariesCollection.createIndex({ fileKey: 1 }, { unique: true });
      } catch (idxErr: any) {
        console.warn('[MongoDB] Non-critical index setup note:', idxErr?.message);
      }

      console.log(`[MongoDB] Connected successfully to single-school database: ${parsedDbName}`);
    } catch (err: any) {
      this.status.connected = false;
      this.status.error = err?.message || 'Failed to connect to MongoDB cluster';
      this.status.activeStorage = 'IN_MEMORY_FALLBACK';
      if (this.client) {
        try {
          await this.client.close();
        } catch {
          // ignore
        }
        this.client = null;
      }
      this.db = null;
      console.warn(`[MongoDB] Connection notice: ${this.status.error}. Operating with high-performance in-memory fallback.`);
    }

    return this.status;
  }

  public getStatus(): MongoConnectionStatus {
    return { ...this.status };
  }

  public isConnected(): boolean {
    return this.status.connected && !!this.db;
  }

  public async getStudents(filter: Record<string, any> = {}): Promise<Student[] | null> {
    if (!this.isConnected() || !this.db) return null;
    try {
      const collection: Collection<Student> = this.db.collection('students');
      return await collection.find(filter).toArray();
    } catch (err) {
      console.warn('[MongoDB] Error querying students:', err);
      return null;
    }
  }

  public async insertStudent(student: Student): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('students');
      await collection.insertOne(student);
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error inserting student:', err);
      return false;
    }
  }

  public async updateStudent(id: string, updates: Partial<Student>): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('students');
      const res = await collection.updateOne({ id }, { $set: updates });
      return res.matchedCount > 0;
    } catch (err) {
      console.warn('[MongoDB] Error updating student:', err);
      return false;
    }
  }

  public async deleteStudent(id: string): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('students');
      const res = await collection.deleteOne({ id });
      return res.deletedCount > 0;
    } catch (err) {
      console.warn('[MongoDB] Error deleting student:', err);
      return false;
    }
  }

  // User Directory & Auth methods for single school
  public async getUsers(filter: Record<string, any> = {}): Promise<UserWithAuth[] | null> {
    if (!this.isConnected() || !this.db) return null;
    try {
      const collection = this.db.collection<UserWithAuth>('users');
      return await collection.find(filter).toArray();
    } catch (err) {
      console.warn('[MongoDB] Error querying users:', err);
      return null;
    }
  }

  public async getUserById(id: string): Promise<UserWithAuth | null> {
    if (!this.isConnected() || !this.db) return null;
    try {
      const collection = this.db.collection<UserWithAuth>('users');
      return await collection.findOne({ id });
    } catch (err) {
      console.warn('[MongoDB] Error querying user by id:', err);
      return null;
    }
  }

  public async getUserByUsernameOrEmail(identifier: string): Promise<UserWithAuth | null> {
    if (!this.isConnected() || !this.db) return null;
    try {
      const collection = this.db.collection<UserWithAuth>('users');
      const lower = identifier.toLowerCase().trim();
      return await collection.findOne({
        $or: [
          { username: lower },
          { email: lower },
          { employeeId: identifier.trim() },
          { studentId: identifier.trim() },
        ],
      });
    } catch (err) {
      console.warn('[MongoDB] Error querying user by identifier:', err);
      return null;
    }
  }

  public async insertUser(user: UserWithAuth): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection<UserWithAuth>('users');
      await collection.insertOne(user);
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error inserting user:', err);
      return false;
    }
  }

  public async updateUser(id: string, updates: Partial<UserWithAuth>): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection<UserWithAuth>('users');
      const res = await collection.updateOne({ id }, { $set: updates });
      return res.matchedCount > 0;
    } catch (err) {
      console.warn('[MongoDB] Error updating user:', err);
      return false;
    }
  }

  public async deleteUser(id: string): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection<UserWithAuth>('users');
      const res = await collection.deleteOne({ id });
      return res.deletedCount > 0;
    } catch (err) {
      console.warn('[MongoDB] Error deleting user:', err);
      return false;
    }
  }

  // --- File Metadata Operations ---
  public async getAllFileMetadata(filter: Record<string, any> = {}): Promise<R2FileMetadata[] | null> {
    if (!this.isConnected() || !this.db) return null;
    try {
      const collection = this.db.collection<R2FileMetadata>('file_metadata');
      return await collection.find(filter).toArray();
    } catch (err) {
      console.warn('[MongoDB] Error querying file metadata:', err);
      return null;
    }
  }

  public async getFileMetadataByKey(fileKey: string): Promise<R2FileMetadata | null> {
    if (!this.isConnected() || !this.db) return null;
    try {
      const collection = this.db.collection<R2FileMetadata>('file_metadata');
      return await collection.findOne({ fileKey });
    } catch (err) {
      console.warn('[MongoDB] Error querying file metadata by key:', err);
      return null;
    }
  }

  public async saveFileMetadata(meta: R2FileMetadata): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection<R2FileMetadata>('file_metadata');
      await collection.updateOne(
        { fileKey: meta.fileKey },
        { $set: meta },
        { upsert: true }
      );
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error saving file metadata:', err);
      return false;
    }
  }

  public async deleteFileMetadata(fileKey: string): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection<R2FileMetadata>('file_metadata');
      const res = await collection.deleteOne({ fileKey });
      return res.deletedCount > 0;
    } catch (err) {
      console.warn('[MongoDB] Error deleting file metadata:', err);
      return false;
    }
  }

  // --- School Settings Operations ---
  public async getSchoolSettings(): Promise<SchoolSettings | null> {
    if (!this.isConnected() || !this.db) return null;
    try {
      const collection = this.db.collection<SchoolSettings>('school_settings');
      return await collection.findOne({ singleSchool: true });
    } catch (err) {
      console.warn('[MongoDB] Error querying school settings:', err);
      return null;
    }
  }

  public async saveSchoolSettings(settings: SchoolSettings): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('school_settings');
      await collection.updateOne(
        { singleSchool: true },
        { $set: { ...settings, singleSchool: true } },
        { upsert: true }
      );
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error saving school settings:', err);
      return false;
    }
  }

  // --- Study Materials Operations ---
  public async getStudyMaterials(filter: Record<string, any> = {}): Promise<StudyMaterial[] | null> {
    if (!this.isConnected() || !this.db) return null;
    try {
      const collection = this.db.collection<StudyMaterial>('study_materials');
      return await collection.find(filter).toArray();
    } catch (err) {
      console.warn('[MongoDB] Error querying study materials:', err);
      return null;
    }
  }

  public async saveStudyMaterial(material: StudyMaterial): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection<StudyMaterial>('study_materials');
      await collection.updateOne(
        { id: material.id },
        { $set: material },
        { upsert: true }
      );
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error saving study material:', err);
      return false;
    }
  }

  public async deleteStudyMaterial(id: string): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('study_materials');
      const res = await collection.deleteOne({ id });
      return res.deletedCount > 0;
    } catch (err) {
      console.warn('[MongoDB] Error deleting study material:', err);
      return false;
    }
  }

  public async saveAllStudyMaterials(materials: StudyMaterial[]): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('study_materials');
      await collection.deleteMany({});
      if (materials.length > 0) {
        await collection.insertMany(materials as any);
      }
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error saving all study materials:', err);
      return false;
    }
  }

  // --- File Binary Storage (Durable Backup in MongoDB) ---
  public async saveFileBinary(fileKey: string, buffer: Buffer, contentType: string): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('file_binaries');
      await collection.updateOne(
        { fileKey },
        {
          $set: {
            fileKey,
            contentType,
            size: buffer.length,
            data: new Binary(buffer),
            updatedAt: new Date(),
          },
        },
        { upsert: true }
      );
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error saving file binary:', err);
      return false;
    }
  }

  public async getFileBinary(fileKey: string): Promise<{ buffer: Buffer; contentType: string } | null> {
    if (!this.isConnected() || !this.db) return null;
    try {
      const collection = this.db.collection('file_binaries');
      const doc = await collection.findOne({ fileKey });
      if (!doc || !doc.data) return null;
      const buffer = doc.data.buffer ? doc.data.buffer : Buffer.from(doc.data);
      return {
        buffer,
        contentType: doc.contentType || 'application/octet-stream',
      };
    } catch (err) {
      console.warn('[MongoDB] Error getting file binary:', err);
      return null;
    }
  }

  public async deleteFileBinary(fileKey: string): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('file_binaries');
      const res = await collection.deleteOne({ fileKey });
      return res.deletedCount > 0;
    } catch (err) {
      console.warn('[MongoDB] Error deleting file binary:', err);
      return false;
    }
  }

  // =========================================================================
  // TEACHERS & STAFF
  // =========================================================================
  public async getStaff(filter: Record<string, any> = {}): Promise<TeacherStaff[] | null> {
    if (!this.isConnected() || !this.db) return null;
    try {
      const collection = this.db.collection<TeacherStaff>('staff');
      return await collection.find(filter).toArray();
    } catch (err) {
      console.warn('[MongoDB] Error querying staff:', err);
      return null;
    }
  }

  public async insertStaff(staffMember: TeacherStaff): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('staff');
      await collection.updateOne({ id: staffMember.id }, { $set: staffMember }, { upsert: true });
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error inserting staff:', err);
      return false;
    }
  }

  public async updateStaff(id: string, updates: Partial<TeacherStaff>): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('staff');
      const res = await collection.updateOne({ id }, { $set: updates });
      return res.matchedCount > 0;
    } catch (err) {
      console.warn('[MongoDB] Error updating staff:', err);
      return false;
    }
  }

  public async deleteStaff(id: string): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('staff');
      const res = await collection.deleteOne({ id });
      return res.deletedCount > 0;
    } catch (err) {
      console.warn('[MongoDB] Error deleting staff:', err);
      return false;
    }
  }

  public async saveAllStaff(staffList: TeacherStaff[]): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('staff');
      await collection.deleteMany({});
      if (staffList.length > 0) {
        await collection.insertMany(staffList as any);
      }
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error saving all staff:', err);
      return false;
    }
  }

  // =========================================================================
  // ACADEMIC CLASSES & SECTIONS
  // =========================================================================
  public async getClasses(): Promise<AcademicClass[] | null> {
    if (!this.isConnected() || !this.db) return null;
    try {
      const collection = this.db.collection<AcademicClass>('classes');
      return await collection.find({}).sort({ numericOrder: 1 }).toArray();
    } catch (err) {
      console.warn('[MongoDB] Error querying classes:', err);
      return null;
    }
  }

  public async insertClass(cls: AcademicClass): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('classes');
      await collection.updateOne({ id: cls.id }, { $set: cls }, { upsert: true });
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error inserting class:', err);
      return false;
    }
  }

  public async updateClass(id: string, updates: Partial<AcademicClass>): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('classes');
      const res = await collection.updateOne({ id }, { $set: updates });
      return res.matchedCount > 0;
    } catch (err) {
      console.warn('[MongoDB] Error updating class:', err);
      return false;
    }
  }

  public async deleteClass(id: string): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('classes');
      const res = await collection.deleteOne({ id });
      return res.deletedCount > 0;
    } catch (err) {
      console.warn('[MongoDB] Error deleting class:', err);
      return false;
    }
  }

  public async saveAllClasses(classesList: AcademicClass[]): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('classes');
      await collection.deleteMany({});
      if (classesList.length > 0) {
        await collection.insertMany(classesList as any);
      }
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error saving all classes:', err);
      return false;
    }
  }

  // =========================================================================
  // SUBJECTS & CURRICULUM
  // =========================================================================
  public async getSubjects(): Promise<Subject[] | null> {
    if (!this.isConnected() || !this.db) return null;
    try {
      const collection = this.db.collection<Subject>('subjects');
      return await collection.find({}).toArray();
    } catch (err) {
      console.warn('[MongoDB] Error querying subjects:', err);
      return null;
    }
  }

  public async insertSubject(subj: Subject): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('subjects');
      await collection.updateOne({ id: subj.id }, { $set: subj }, { upsert: true });
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error inserting subject:', err);
      return false;
    }
  }

  public async updateSubject(id: string, updates: Partial<Subject>): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('subjects');
      const res = await collection.updateOne({ id }, { $set: updates });
      return res.matchedCount > 0;
    } catch (err) {
      console.warn('[MongoDB] Error updating subject:', err);
      return false;
    }
  }

  public async deleteSubject(id: string): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('subjects');
      const res = await collection.deleteOne({ id });
      return res.deletedCount > 0;
    } catch (err) {
      console.warn('[MongoDB] Error deleting subject:', err);
      return false;
    }
  }

  public async saveAllSubjects(subjectsList: Subject[]): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('subjects');
      await collection.deleteMany({});
      if (subjectsList.length > 0) {
        await collection.insertMany(subjectsList as any);
      }
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error saving all subjects:', err);
      return false;
    }
  }

  // =========================================================================
  // MASTER TIMETABLE & PERIOD CONFIGURATIONS
  // =========================================================================
  public async getTimetable(): Promise<TimetableSlot[] | null> {
    if (!this.isConnected() || !this.db) return null;
    try {
      const collection = this.db.collection<TimetableSlot>('timetables');
      return await collection.find({}).toArray();
    } catch (err) {
      console.warn('[MongoDB] Error querying timetable:', err);
      return null;
    }
  }

  public async insertTimetableSlot(slot: TimetableSlot): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('timetables');
      await collection.updateOne({ id: slot.id }, { $set: slot }, { upsert: true });
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error inserting timetable slot:', err);
      return false;
    }
  }

  public async deleteTimetableSlot(id: string): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('timetables');
      const res = await collection.deleteOne({ id });
      return res.deletedCount > 0;
    } catch (err) {
      console.warn('[MongoDB] Error deleting timetable slot:', err);
      return false;
    }
  }

  public async saveAllTimetable(slots: TimetableSlot[]): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('timetables');
      await collection.deleteMany({});
      if (slots.length > 0) {
        await collection.insertMany(slots as any);
      }
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error saving all timetable slots:', err);
      return false;
    }
  }

  public async getTimetablePeriods(): Promise<TimetablePeriodConfig[] | null> {
    if (!this.isConnected() || !this.db) return null;
    try {
      const collection = this.db.collection<TimetablePeriodConfig>('timetable_periods');
      return await collection.find({}).sort({ periodNumber: 1 }).toArray();
    } catch (err) {
      console.warn('[MongoDB] Error querying timetable periods:', err);
      return null;
    }
  }

  public async saveAllTimetablePeriods(periods: TimetablePeriodConfig[]): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('timetable_periods');
      await collection.deleteMany({});
      if (periods.length > 0) {
        await collection.insertMany(periods as any);
      }
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error saving timetable periods:', err);
      return false;
    }
  }

  // =========================================================================
  // ATTENDANCE (STUDENT & STAFF)
  // =========================================================================
  public async getAttendance(filter: Record<string, any> = {}): Promise<AttendanceRecord[] | null> {
    if (!this.isConnected() || !this.db) return null;
    try {
      const collection = this.db.collection<AttendanceRecord>('attendance');
      return await collection.find(filter).toArray();
    } catch (err) {
      console.warn('[MongoDB] Error querying attendance:', err);
      return null;
    }
  }

  public async saveAllAttendance(records: AttendanceRecord[]): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('attendance');
      await collection.deleteMany({});
      if (records.length > 0) {
        await collection.insertMany(records as any);
      }
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error saving all attendance:', err);
      return false;
    }
  }

  public async insertAttendanceBatch(records: AttendanceRecord[]): Promise<boolean> {
    if (!this.isConnected() || !this.db || !records.length) return false;
    try {
      const collection = this.db.collection('attendance');
      for (const rec of records) {
        await collection.updateOne(
          { date: rec.date, studentId: rec.studentId },
          { $set: rec },
          { upsert: true }
        );
      }
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error batch inserting attendance:', err);
      return false;
    }
  }

  public async getStaffAttendance(filter: Record<string, any> = {}): Promise<StaffAttendanceRecord[] | null> {
    if (!this.isConnected() || !this.db) return null;
    try {
      const collection = this.db.collection<StaffAttendanceRecord>('staff_attendance');
      return await collection.find(filter).toArray();
    } catch (err) {
      console.warn('[MongoDB] Error querying staff attendance:', err);
      return null;
    }
  }

  public async saveAllStaffAttendance(records: StaffAttendanceRecord[]): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('staff_attendance');
      await collection.deleteMany({});
      if (records.length > 0) {
        await collection.insertMany(records as any);
      }
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error saving all staff attendance:', err);
      return false;
    }
  }

  public async insertStaffAttendanceBatch(records: StaffAttendanceRecord[]): Promise<boolean> {
    if (!this.isConnected() || !this.db || !records.length) return false;
    try {
      const collection = this.db.collection('staff_attendance');
      for (const rec of records) {
        await collection.updateOne(
          { date: rec.date, staffId: rec.staffId },
          { $set: rec },
          { upsert: true }
        );
      }
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error batch inserting staff attendance:', err);
      return false;
    }
  }

  // =========================================================================
  // FEES (STRUCTURES & PAYMENTS)
  // =========================================================================
  public async getFeeStructures(): Promise<FeeStructure[] | null> {
    if (!this.isConnected() || !this.db) return null;
    try {
      const collection = this.db.collection<FeeStructure>('fee_structures');
      return await collection.find({}).toArray();
    } catch (err) {
      console.warn('[MongoDB] Error querying fee structures:', err);
      return null;
    }
  }

  public async insertFeeStructure(structure: FeeStructure): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('fee_structures');
      await collection.updateOne({ id: structure.id }, { $set: structure }, { upsert: true });
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error inserting fee structure:', err);
      return false;
    }
  }

  public async updateFeeStructure(id: string, updates: Partial<FeeStructure>): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('fee_structures');
      const res = await collection.updateOne({ id }, { $set: updates });
      return res.matchedCount > 0;
    } catch (err) {
      console.warn('[MongoDB] Error updating fee structure:', err);
      return false;
    }
  }

  public async deleteFeeStructure(id: string): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('fee_structures');
      const res = await collection.deleteOne({ id });
      return res.deletedCount > 0;
    } catch (err) {
      console.warn('[MongoDB] Error deleting fee structure:', err);
      return false;
    }
  }

  public async saveAllFeeStructures(structures: FeeStructure[]): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('fee_structures');
      await collection.deleteMany({});
      if (structures.length > 0) {
        await collection.insertMany(structures as any);
      }
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error saving fee structures:', err);
      return false;
    }
  }

  public async getFeePayments(): Promise<FeePayment[] | null> {
    if (!this.isConnected() || !this.db) return null;
    try {
      const collection = this.db.collection<FeePayment>('fee_payments');
      return await collection.find({}).toArray();
    } catch (err) {
      console.warn('[MongoDB] Error querying fee payments:', err);
      return null;
    }
  }

  public async insertFeePayment(payment: FeePayment): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('fee_payments');
      await collection.updateOne({ id: payment.id }, { $set: payment }, { upsert: true });
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error inserting fee payment:', err);
      return false;
    }
  }

  public async saveAllFeePayments(payments: FeePayment[]): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('fee_payments');
      await collection.deleteMany({});
      if (payments.length > 0) {
        await collection.insertMany(payments as any);
      }
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error saving fee payments:', err);
      return false;
    }
  }

  // =========================================================================
  // EXAMINATIONS & MARKS RESULTS
  // =========================================================================
  public async getExams(): Promise<Exam[] | null> {
    if (!this.isConnected() || !this.db) return null;
    try {
      const collection = this.db.collection<Exam>('exams');
      return await collection.find({}).toArray();
    } catch (err) {
      console.warn('[MongoDB] Error querying exams:', err);
      return null;
    }
  }

  public async insertExam(exam: Exam): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('exams');
      await collection.updateOne({ id: exam.id }, { $set: exam }, { upsert: true });
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error inserting exam:', err);
      return false;
    }
  }

  public async updateExam(id: string, updates: Partial<Exam>): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('exams');
      const res = await collection.updateOne({ id }, { $set: updates });
      return res.matchedCount > 0;
    } catch (err) {
      console.warn('[MongoDB] Error updating exam:', err);
      return false;
    }
  }

  public async deleteExam(id: string): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('exams');
      const res = await collection.deleteOne({ id });
      return res.deletedCount > 0;
    } catch (err) {
      console.warn('[MongoDB] Error deleting exam:', err);
      return false;
    }
  }

  public async saveAllExams(examsList: Exam[]): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('exams');
      await collection.deleteMany({});
      if (examsList.length > 0) {
        await collection.insertMany(examsList as any);
      }
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error saving all exams:', err);
      return false;
    }
  }

  public async getExamMarks(): Promise<ExamMark[] | null> {
    if (!this.isConnected() || !this.db) return null;
    try {
      const collection = this.db.collection<ExamMark>('exam_marks');
      return await collection.find({}).toArray();
    } catch (err) {
      console.warn('[MongoDB] Error querying exam marks:', err);
      return null;
    }
  }

  public async insertExamMarksBatch(marks: ExamMark[]): Promise<boolean> {
    if (!this.isConnected() || !this.db || !marks.length) return false;
    try {
      const collection = this.db.collection('exam_marks');
      for (const m of marks) {
        await collection.updateOne(
          { examId: m.examId, studentId: m.studentId, subjectId: m.subjectId },
          { $set: m },
          { upsert: true }
        );
      }
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error batch inserting marks:', err);
      return false;
    }
  }

  public async saveAllExamMarks(marks: ExamMark[]): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('exam_marks');
      await collection.deleteMany({});
      if (marks.length > 0) {
        await collection.insertMany(marks as any);
      }
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error saving exam marks:', err);
      return false;
    }
  }

  // =========================================================================
  // NOTICES
  // =========================================================================
  public async getNotices(): Promise<Notice[] | null> {
    if (!this.isConnected() || !this.db) return null;
    try {
      const collection = this.db.collection<Notice>('notices');
      return await collection.find({}).toArray();
    } catch (err) {
      console.warn('[MongoDB] Error querying notices:', err);
      return null;
    }
  }

  public async insertNotice(notice: Notice): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('notices');
      await collection.updateOne({ id: notice.id }, { $set: notice }, { upsert: true });
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error inserting notice:', err);
      return false;
    }
  }

  public async deleteNotice(id: string): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('notices');
      const res = await collection.deleteOne({ id });
      return res.deletedCount > 0;
    } catch (err) {
      console.warn('[MongoDB] Error deleting notice:', err);
      return false;
    }
  }

  public async saveAllNotices(noticesList: Notice[]): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('notices');
      await collection.deleteMany({});
      if (noticesList.length > 0) {
        await collection.insertMany(noticesList as any);
      }
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error saving notices:', err);
      return false;
    }
  }

  // =========================================================================
  // HOMEWORK
  // =========================================================================
  public async getHomework(): Promise<Homework[] | null> {
    if (!this.isConnected() || !this.db) return null;
    try {
      const collection = this.db.collection<Homework>('homework');
      return await collection.find({}).toArray();
    } catch (err) {
      console.warn('[MongoDB] Error querying homework:', err);
      return null;
    }
  }

  public async insertHomework(hw: Homework): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('homework');
      await collection.updateOne({ id: hw.id }, { $set: hw }, { upsert: true });
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error inserting homework:', err);
      return false;
    }
  }

  public async saveAllHomework(hwList: Homework[]): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('homework');
      await collection.deleteMany({});
      if (hwList.length > 0) {
        await collection.insertMany(hwList as any);
      }
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error saving homework:', err);
      return false;
    }
  }

  // =========================================================================
  // HOSTELS & ROOMS
  // =========================================================================
  public async getHostels(): Promise<Hostel[] | null> {
    if (!this.isConnected() || !this.db) return null;
    try {
      const collection = this.db.collection<Hostel>('hostels');
      return await collection.find({}).toArray();
    } catch (err) {
      console.warn('[MongoDB] Error querying hostels:', err);
      return null;
    }
  }

  public async saveAllHostels(list: Hostel[]): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('hostels');
      await collection.deleteMany({});
      if (list.length > 0) {
        await collection.insertMany(list as any);
      }
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error saving hostels:', err);
      return false;
    }
  }

  public async getHostelRooms(): Promise<HostelRoom[] | null> {
    if (!this.isConnected() || !this.db) return null;
    try {
      const collection = this.db.collection<HostelRoom>('hostel_rooms');
      return await collection.find({}).toArray();
    } catch (err) {
      console.warn('[MongoDB] Error querying hostel rooms:', err);
      return null;
    }
  }

  public async saveAllHostelRooms(list: HostelRoom[]): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('hostel_rooms');
      await collection.deleteMany({});
      if (list.length > 0) {
        await collection.insertMany(list as any);
      }
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error saving hostel rooms:', err);
      return false;
    }
  }

  // =========================================================================
  // TRANSPORT (VEHICLES & ROUTES)
  // =========================================================================
  public async getVehicles(): Promise<TransportVehicle[] | null> {
    if (!this.isConnected() || !this.db) return null;
    try {
      const collection = this.db.collection<TransportVehicle>('transport_vehicles');
      return await collection.find({}).toArray();
    } catch (err) {
      console.warn('[MongoDB] Error querying vehicles:', err);
      return null;
    }
  }

  public async saveAllVehicles(list: TransportVehicle[]): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('transport_vehicles');
      await collection.deleteMany({});
      if (list.length > 0) {
        await collection.insertMany(list as any);
      }
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error saving vehicles:', err);
      return false;
    }
  }

  public async getRoutes(): Promise<TransportRoute[] | null> {
    if (!this.isConnected() || !this.db) return null;
    try {
      const collection = this.db.collection<TransportRoute>('transport_routes');
      return await collection.find({}).toArray();
    } catch (err) {
      console.warn('[MongoDB] Error querying routes:', err);
      return null;
    }
  }

  public async saveAllRoutes(list: TransportRoute[]): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('transport_routes');
      await collection.deleteMany({});
      if (list.length > 0) {
        await collection.insertMany(list as any);
      }
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error saving routes:', err);
      return false;
    }
  }

  // =========================================================================
  // AUDIT LOGS
  // =========================================================================
  public async getAuditLogs(): Promise<AuditLog[] | null> {
    if (!this.isConnected() || !this.db) return null;
    try {
      const collection = this.db.collection<AuditLog>('audit_logs');
      return await collection.find({}).sort({ timestamp: -1 }).limit(500).toArray();
    } catch (err) {
      console.warn('[MongoDB] Error querying audit logs:', err);
      return null;
    }
  }

  public async insertAuditLog(log: AuditLog): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('audit_logs');
      await collection.insertOne(log as any);
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error inserting audit log:', err);
      return false;
    }
  }

  public async saveAllAuditLogs(logs: AuditLog[]): Promise<boolean> {
    if (!this.isConnected() || !this.db) return false;
    try {
      const collection = this.db.collection('audit_logs');
      await collection.deleteMany({});
      if (logs.length > 0) {
        await collection.insertMany(logs as any);
      }
      return true;
    } catch (err) {
      console.warn('[MongoDB] Error saving audit logs:', err);
      return false;
    }
  }
}

export const mongoService = new MongoService();
