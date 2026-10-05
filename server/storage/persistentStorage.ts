import mongoose from 'mongoose';
import {
  R2FileMetadata,
  SchoolSettings,
  Student,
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
  ClassFeeConfiguration,
  TransportSlab,
  FeeLedgerEntry,
  Exam,
  ExamMark,
  Notice,
  Homework,
  Hostel,
  HostelRoom,
  HostelAllocation,
  TransportVehicle,
  TransportRoute,
  AuditLog,
  AdminAccount,
  ParentAccount,
  StaffLeave,
  StaffPayrollRecord,
  Holiday,
} from '../../src/types/index.ts';
import { sanitizeMongoUri, mongoService } from '../db/mongo.ts';
import { r2StorageService } from './R2StorageService.ts';
import {
  SchoolSettingsModel,
  UserModel,
  ClassModel,
  SubjectModel,
  StudentModel,
  StaffModel,
  StaffLeaveModel,
  StaffPayrollModel,
  TimetableSlotModel,
  TimetablePeriodModel,
  AttendanceModel,
  StaffAttendanceModel,
  FeeStructureModel,
  ClassFeeConfigModel,
  FeePaymentModel,
  FeeLedgerModel,
  TransportVehicleModel,
  TransportRouteModel,
  TransportSlabModel,
  HostelModel,
  HostelRoomModel,
  HostelAllocationModel,
  ExamModel,
  ExamMarkModel,
  HomeworkModel,
  NoticeModel,
  StudyMaterialModel,
  FacilityModel,
  GalleryItemModel,
  HeroSlideModel,
  LeadershipProfileModel,
  WebsiteEventModel,
  AdmissionEnquiryModel,
  WebsiteContentModel,
  AuditLogModel,
  FileMetadataModel,
  HolidayModel,
} from '../models/index.ts';

class PersistentStorageManager {
  private inMemoryCache = new Map<string, { data: Buffer; contentType: string }>();
  private fileMetadataMap = new Map<string, R2FileMetadata>();
  private initialized = false;
  private keepAliveTimer: any = null;

  public async initialize(): Promise<void> {
    if (this.initialized) return;

    // Connect to MongoDB Atlas via Mongoose
    const rawUri = process.env.MONGODB_URI;
    if (!rawUri) {
      throw new Error('[PersistentStorage] MONGODB_URI environment variable is not defined');
    }

    const cleanUri = sanitizeMongoUri(rawUri);
    if (mongoose.connection.readyState !== 1) {
      await mongoose.connect(cleanUri, {
        dbName: 'pds_school_erp',
        maxPoolSize: 20,
        minPoolSize: 2,
        maxIdleTimeMS: 45000,
        socketTimeoutMS: 45000,
        serverSelectionTimeoutMS: 10000,
        heartbeatFrequencyMS: 10000,
        autoIndex: false,
      });
      console.log('[PersistentStorage] Mongoose connected successfully to database:', mongoose.connection.name);
    }

    mongoose.connection.on('disconnected', () => {
      console.warn('[PersistentStorage] Mongoose connection disconnected. Attempting auto-reconnect in 2s...');
      setTimeout(() => {
        this.ensureConnected().catch((err) =>
          console.warn('[PersistentStorage] Reconnect failed:', err?.message)
        );
      }, 2000);
    });
    mongoose.connection.on('error', (err) => {
      console.error('[PersistentStorage] Mongoose connection error:', err?.message);
    });

    // Start background database keep-alive ping loop every 30s to prevent idle NAT timeouts
    if (!this.keepAliveTimer) {
      this.keepAliveTimer = setInterval(async () => {
        try {
          if (mongoose.connection.readyState === 1 && mongoose.connection.db) {
            await mongoose.connection.db.command({ ping: 1 });
          } else {
            await this.ensureConnected();
          }
          await mongoService.ensureConnected().catch(() => {});
        } catch (e: any) {
          console.warn('[PersistentStorage] Database keep-alive ping detected stale connection, refreshing:', e?.message);
          try {
            await mongoose.disconnect();
            await this.ensureConnected();
          } catch {}
        }
      }, 30000);
    }

    // Connect native MongoService
    try {
      await mongoService.init();
    } catch (e: any) {
      console.warn('[PersistentStorage] Native MongoService init notice:', e?.message);
    }

    // Preload file metadata cache from MongoDB
    try {
      const metas = await FileMetadataModel.find().lean();
      metas.forEach((m) => {
        const { _id, __v, ...clean } = m as any;
        this.fileMetadataMap.set(clean.fileKey, clean as R2FileMetadata);
      });
    } catch (err: any) {
      console.warn('[PersistentStorage] Notice loading file metadata from MongoDB:', err?.message);
    }

    this.initialized = true;
    console.log(
      `[PersistentStorage] MongoDB-backed architecture active with ${this.fileMetadataMap.size} files tracked. Single source of truth: MongoDB Atlas.`
    );
  }

  public deduplicateById<T>(items: T[]): T[] {
    if (!Array.isArray(items)) return [];
    const seen = new Set<string>();
    const result: T[] = [];
    for (const item of items) {
      const id = (item as any)?.id || (item as any)?._id;
      if (id) {
        const idStr = String(id);
        if (seen.has(idStr)) continue;
        seen.add(idStr);
      }
      result.push(item);
    }
    return result;
  }

  private cleanDoc<T>(doc: any): T {
    if (!doc) return doc;
    const { _id, __v, ...clean } = doc;
    return clean as T;
  }

  // --- Binary File Storage (Cloudflare R2 + In-Memory Cache) ---

  public async saveFile(
    fileKey: string,
    buffer: Buffer,
    contentType: string
  ): Promise<{ success: boolean; filePath: string }> {
    const sanitizedKey = fileKey.replace(/^\/+/, '');

    // In-memory fast cache for recent requests
    this.inMemoryCache.set(sanitizedKey, { data: buffer, contentType });

    // Upload to live Cloudflare R2 if configured
    if (r2StorageService.isConfigured) {
      try {
        await r2StorageService.uploadObjectBuffer(sanitizedKey, buffer, contentType);
      } catch (e: any) {
        console.warn(`[PersistentStorage] Live R2 upload notice for ${sanitizedKey}:`, e?.message);
      }
    }

    return { success: true, filePath: sanitizedKey };
  }

  public async getFile(
    fileKey: string
  ): Promise<{ data: Buffer; contentType: string } | null> {
    if (!fileKey || typeof fileKey !== 'string') return null;
    const sanitizedKey = fileKey.replace(/^\/+/, '');

    // 1. Check in-memory fast cache
    if (this.inMemoryCache.has(sanitizedKey)) {
      return this.inMemoryCache.get(sanitizedKey)!;
    }

    // 2. Fetch from live Cloudflare R2 if configured
    if (r2StorageService.isConfigured) {
      try {
        const r2Item = await r2StorageService.getObjectBuffer(sanitizedKey);
        if (r2Item && r2Item.buffer) {
          const result = { data: r2Item.buffer, contentType: r2Item.contentType || 'application/octet-stream' };
          this.inMemoryCache.set(sanitizedKey, result);
          return result;
        }
      } catch {
        // Fall through
      }
    }

    // 3. Check MongoDB binary store if present
    try {
      const mongoBinary = await mongoService.getFileBinary(sanitizedKey);
      if (mongoBinary && mongoBinary.buffer) {
        const result = { data: mongoBinary.buffer, contentType: mongoBinary.contentType || 'application/octet-stream' };
        this.inMemoryCache.set(sanitizedKey, result);
        return result;
      }
    } catch {
      // ignore
    }

    // 4. Check local filesystem storage (e.g. data/storage/, public/, etc.)
    try {
      const fs = await import('fs');
      const path = await import('path');
      const possiblePaths = [
        path.resolve(process.cwd(), sanitizedKey),
        path.resolve(process.cwd(), 'data/storage', sanitizedKey),
        path.resolve(process.cwd(), 'data', sanitizedKey),
        path.resolve(process.cwd(), 'public', sanitizedKey),
      ];
      for (const p of possiblePaths) {
        if (fs.existsSync(p)) {
          const stat = fs.statSync(p);
          if (stat.isFile() && stat.size > 0) {
            const data = fs.readFileSync(p);
            let contentType = 'application/octet-stream';
            if (p.toLowerCase().endsWith('.png')) contentType = 'image/png';
            else if (p.toLowerCase().endsWith('.jpg') || p.toLowerCase().endsWith('.jpeg')) contentType = 'image/jpeg';
            else if (p.toLowerCase().endsWith('.webp')) contentType = 'image/webp';
            else if (p.toLowerCase().endsWith('.pdf')) contentType = 'application/pdf';
            else if (p.toLowerCase().endsWith('.svg')) contentType = 'image/svg+xml';
            const result = { data, contentType };
            this.inMemoryCache.set(sanitizedKey, result);
            return result;
          }
        }
      }
    } catch {
      // ignore
    }

    return null;
  }

  public async deleteFile(fileKey: string): Promise<boolean> {
    const sanitizedKey = fileKey.replace(/^\/+/, '');
    this.inMemoryCache.delete(sanitizedKey);
    if (r2StorageService.isConfigured) {
      await r2StorageService.deleteObject(sanitizedKey).catch(() => {});
    }
    await this.deleteFileMetadata(sanitizedKey).catch(() => {});
    await mongoService.deleteFileBinary(sanitizedKey).catch(() => {});
    return true;
  }

  // --- File Metadata (MongoDB FileMetadata collection) ---

  public async saveFileMetadata(meta: R2FileMetadata): Promise<void> {
    this.fileMetadataMap.set(meta.fileKey, meta);
    const { _id, ...clean } = meta as any;
    await FileMetadataModel.findOneAndUpdate(
      { fileKey: clean.fileKey },
      { $set: clean },
      { upsert: true, returnDocument: 'after' }
    );
  }

  public async deleteFileMetadata(fileKey: string): Promise<boolean> {
    this.fileMetadataMap.delete(fileKey);
    const res = await FileMetadataModel.deleteOne({ fileKey });
    return res.deletedCount > 0;
  }

  public getFileMetadata(fileKey: string): R2FileMetadata | null {
    return this.fileMetadataMap.get(fileKey) || null;
  }

  public getAllFileMetadata(folder?: string): R2FileMetadata[] {
    const all = Array.from(this.fileMetadataMap.values());
    if (folder) {
      return all.filter((m) => m.folder === folder);
    }
    return all;
  }

  public async loadAllFileMetadata(folder?: string): Promise<R2FileMetadata[]> {
    await this.ensureConnected();
    try {
      const metas = await FileMetadataModel.find().lean();
      this.fileMetadataMap.clear();
      metas.forEach((m) => {
        const { _id, __v, ...clean } = m as any;
        this.fileMetadataMap.set(clean.fileKey, clean as R2FileMetadata);
      });
    } catch (e: any) {
      console.warn('[PersistentStorage] Failed to refresh file metadata from MongoDB:', e?.message);
    }
    return this.getAllFileMetadata(folder);
  }

  // --- Students ---

  public async loadStudents(): Promise<Student[]> {
    const docs = await StudentModel.find().lean();
    return this.deduplicateById(docs.map((d) => this.cleanDoc<Student>(d)));
  }

  public async saveStudents(students: Student[]): Promise<void> {
    if (!Array.isArray(students) || students.length === 0) return;
    const ops = students.map((s) => {
      const { _id, ...clean } = s as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await StudentModel.bulkWrite(ops, { ordered: false });
  }

  public saveStudentsToDisk(students: Student[], _syncToMongo = true): void {
    this.saveStudents(students).catch((err) => {
      console.error('[PersistentStorage] Error saving students to MongoDB:', err);
    });
  }

  public async saveStudent(student: Student): Promise<void> {
    const { _id, ...clean } = student as any;
    try {
      await StudentModel.updateOne({ id: clean.id }, { $set: clean }, { upsert: true }).maxTimeMS(5000);
    } catch (err: any) {
      console.warn('[PersistentStorage] saveStudent notice:', err?.message);
    }
  }

  // --- School Settings ---

  public async loadSchoolSettings(): Promise<SchoolSettings> {
    const doc = await SchoolSettingsModel.findOne({ singleSchool: true }).lean();
    if (doc) {
      return this.cleanDoc<SchoolSettings>(doc);
    }
    const newDoc = await SchoolSettingsModel.create({
      singleSchool: true,
      schoolName: 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR',
      schoolCode: 'PDS-7821',
      affiliationNumber: 'CBSE-AFF-2026-8901',
      affiliatedBoard: 'CBSE',
      principalName: 'Dr. Ramesh Chandra Sharma',
      contactNumber: '+91 94312 87650',
      email: 'principal@pdsresidential.edu.in',
      schoolAddress: 'Campus-1, Vidya Vihar, Sheohar, Bihar - 843329',
      currentAcademicSession: '2026-2027',
    });
    return this.cleanDoc<SchoolSettings>(newDoc);
  }

  public async saveSchoolSettings(settings: SchoolSettings): Promise<void> {
    const { _id, ...clean } = settings as any;
    await SchoolSettingsModel.findOneAndUpdate(
      { singleSchool: true },
      { $set: { ...clean, singleSchool: true } },
      { upsert: true, returnDocument: 'after' }
    );
  }

  public saveSchoolSettingsToDisk(settings: SchoolSettings): void {
    this.saveSchoolSettings(settings).catch((err) => {
      console.error('[PersistentStorage] Error saving school settings to MongoDB:', err);
    });
  }

  // --- Study Materials ---

  public async loadStudyMaterials(): Promise<StudyMaterial[]> {
    const docs = await StudyMaterialModel.find().lean();
    return docs.map((d) => this.cleanDoc<StudyMaterial>(d));
  }

  public async saveStudyMaterials(materials: StudyMaterial[]): Promise<void> {
    if (!Array.isArray(materials) || materials.length === 0) return;
    const ops = materials.map((m) => {
      const { _id, ...clean } = m as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await StudyMaterialModel.bulkWrite(ops, { ordered: false });
  }

  public saveStudyMaterialsToDisk(materials: StudyMaterial[]): void {
    this.saveStudyMaterials(materials).catch((err) => {
      console.error('[PersistentStorage] Error saving study materials to MongoDB:', err);
    });
  }

  // --- Staff ---

  public async loadStaff(): Promise<TeacherStaff[]> {
    const docs = await StaffModel.find().lean();
    return docs.map((d) => {
      const item = this.cleanDoc<TeacherStaff>(d);
      // Safe migration: map legacy HEAD_OF_DEPARTMENT designations to supported designation
      if (item.designation && /head of department|\bhod\b/i.test(item.designation)) {
        item.designation = 'PGT Teacher';
      }
      if (!item.portalRole && item.systemRole) {
        item.portalRole = item.systemRole;
      }
      return item;
    });
  }

  public async saveStaff(staffList: TeacherStaff[]): Promise<void> {
    if (!Array.isArray(staffList) || staffList.length === 0) return;
    const ops = staffList.map((s) => {
      const { _id, ...clean } = s as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await StaffModel.bulkWrite(ops, { ordered: false });
  }

  public saveStaffToDisk(staffList: TeacherStaff[]): void {
    this.saveStaff(staffList).catch((err) => {
      console.error('[PersistentStorage] Error saving staff to MongoDB:', err);
    });
  }

  // --- Classes ---

  public async loadClasses(): Promise<AcademicClass[]> {
    const docs = await ClassModel.find().sort({ numericOrder: 1 }).lean();
    return docs.map((d) => this.cleanDoc<AcademicClass>(d));
  }

  public async saveClasses(classesList: AcademicClass[]): Promise<void> {
    if (!Array.isArray(classesList)) return;
    if (classesList.length === 0) {
      await ClassModel.deleteMany({});
      return;
    }
    const currentIds = classesList.map((c) => c.id).filter(Boolean);
    if (currentIds.length > 0) {
      await ClassModel.deleteMany({ id: { $nin: currentIds } });
    }
    const ops = classesList.map((c) => {
      const { _id, ...clean } = c as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await ClassModel.bulkWrite(ops, { ordered: false });
  }

  public async deleteClass(id: string): Promise<boolean> {
    try {
      const conditions: any[] = [{ id }, { name: id }];
      if (mongoose.Types.ObjectId.isValid(id) && id.length === 24) {
        conditions.push({ _id: new mongoose.Types.ObjectId(id) });
      }
      const res = await ClassModel.deleteMany({ $or: conditions });
      return (res.deletedCount || 0) > 0;
    } catch (err) {
      console.warn('[PersistentStorage] Error deleting class from MongoDB:', err);
      return false;
    }
  }

  public saveClassesToDisk(classesList: AcademicClass[]): void {
    this.saveClasses(classesList).catch((err) => {
      console.error('[PersistentStorage] Error saving classes to MongoDB:', err);
    });
  }

  // --- Subjects ---

  public async loadSubjects(): Promise<Subject[]> {
    const docs = await SubjectModel.find().lean();
    return docs.map((d) => this.cleanDoc<Subject>(d));
  }

  public async saveSubjects(subjectsList: Subject[]): Promise<void> {
    if (!Array.isArray(subjectsList) || subjectsList.length === 0) return;
    const ops = subjectsList.map((s) => {
      const { _id, ...clean } = s as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await SubjectModel.bulkWrite(ops, { ordered: false });
  }

  public saveSubjectsToDisk(subjectsList: Subject[]): void {
    this.saveSubjects(subjectsList).catch((err) => {
      console.error('[PersistentStorage] Error saving subjects to MongoDB:', err);
    });
  }

  // --- Timetable ---

  public async loadTimetable(): Promise<TimetableSlot[]> {
    const docs = await TimetableSlotModel.find().lean();
    return docs.map((d) => this.cleanDoc<TimetableSlot>(d));
  }

  public async saveTimetable(slots: TimetableSlot[]): Promise<void> {
    if (!Array.isArray(slots)) return;
    await TimetableSlotModel.deleteMany({});
    if (slots.length > 0) {
      const ops = slots.map((s) => {
        const { _id, ...clean } = s as any;
        return {
          updateOne: {
            filter: { id: clean.id },
            update: { $set: clean },
            upsert: true,
          },
        };
      });
      await TimetableSlotModel.bulkWrite(ops, { ordered: false });
    }
  }

  public async saveTimetableAsync(slots: TimetableSlot[]): Promise<void> {
    return this.saveTimetable(slots);
  }

  public saveTimetableToDisk(slots: TimetableSlot[]): void {
    this.saveTimetable(slots).catch((err) => {
      console.error('[PersistentStorage] Error saving timetable to MongoDB:', err);
    });
  }

  public async loadTimetablePeriods(): Promise<TimetablePeriodConfig[]> {
    const docs = await TimetablePeriodModel.find().sort({ periodNumber: 1 }).lean();
    return docs.map((d) => {
      const clean = this.cleanDoc<TimetablePeriodConfig>(d);
      return {
        ...clean,
        name: clean.name || (clean as any).label || `Period ${clean.periodNumber}`,
      };
    });
  }

  public async saveTimetablePeriods(periods: TimetablePeriodConfig[]): Promise<void> {
    if (!Array.isArray(periods) || periods.length === 0) return;
    const ops = periods.map((p) => {
      const { _id, ...clean } = p as any;
      if (!clean.label && clean.name) clean.label = clean.name;
      if (!clean.name && clean.label) clean.name = clean.label;
      return {
        updateOne: {
          filter: { periodNumber: clean.periodNumber },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await TimetablePeriodModel.bulkWrite(ops, { ordered: false });
  }

  public saveTimetablePeriodsToDisk(periods: TimetablePeriodConfig[]): void {
    this.saveTimetablePeriods(periods).catch((err) => {
      console.error('[PersistentStorage] Error saving timetable periods to MongoDB:', err);
    });
  }

  // --- Attendance ---

  public async loadAttendance(): Promise<AttendanceRecord[]> {
    const docs = await AttendanceModel.find().lean();
    return docs.map((d) => this.cleanDoc<AttendanceRecord>(d));
  }

  public async saveAttendance(records: AttendanceRecord[]): Promise<void> {
    if (!Array.isArray(records) || records.length === 0) return;
    const ops = records.map((r) => {
      const { _id, ...clean } = r as any;
      return {
        updateOne: {
          filter: {
            $or: [
              { studentId: clean.studentId, date: clean.date },
              { id: clean.id }
            ]
          },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await AttendanceModel.bulkWrite(ops, { ordered: false });
  }

  public saveAttendanceToDisk(records: AttendanceRecord[]): void {
    this.saveAttendance(records).catch((err) => {
      console.error('[PersistentStorage] Error saving attendance to MongoDB:', err);
    });
  }

  public async loadStaffAttendance(): Promise<StaffAttendanceRecord[]> {
    const docs = await StaffAttendanceModel.find().lean();
    return docs.map((d) => this.cleanDoc<StaffAttendanceRecord>(d));
  }

  public async saveStaffAttendance(records: StaffAttendanceRecord[]): Promise<void> {
    if (!Array.isArray(records) || records.length === 0) return;
    const ops = records.map((r) => {
      const { _id, ...clean } = r as any;
      return {
        updateOne: {
          filter: {
            $or: [
              { staffId: clean.staffId, date: clean.date },
              { employeeId: clean.employeeId, date: clean.date },
              { id: clean.id }
            ]
          },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await StaffAttendanceModel.bulkWrite(ops, { ordered: false });
  }

  public saveStaffAttendanceToDisk(records: StaffAttendanceRecord[]): void {
    this.saveStaffAttendance(records).catch((err) => {
      console.error('[PersistentStorage] Error saving staff attendance to MongoDB:', err);
    });
  }

  // --- Holidays ---

  public async loadHolidays(): Promise<Holiday[]> {
    const docs = await HolidayModel.find().sort({ date: 1 }).lean();
    return docs.map((d) => this.cleanDoc<Holiday>(d));
  }

  public async saveHolidays(holidaysList: Holiday[]): Promise<void> {
    if (!Array.isArray(holidaysList) || holidaysList.length === 0) return;
    const ops = holidaysList.map((h) => {
      const { _id, ...clean } = h as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await HolidayModel.bulkWrite(ops, { ordered: false });
  }

  public saveHolidaysToDisk(holidaysList: Holiday[]): void {
    this.saveHolidays(holidaysList).catch((err) => {
      console.error('[PersistentStorage] Error saving holidays to MongoDB:', err);
    });
  }

  public async deleteHoliday(id: string): Promise<void> {
    await HolidayModel.deleteOne({ id });
  }

  // --- Staff Leaves ---

  public async loadStaffLeaves(): Promise<StaffLeave[]> {
    const docs = await StaffLeaveModel.find().sort({ appliedAt: -1 }).lean();
    return docs.map((d) => this.cleanDoc<StaffLeave>(d));
  }

  public async saveStaffLeaves(leaves: StaffLeave[]): Promise<void> {
    if (!Array.isArray(leaves) || leaves.length === 0) return;
    const ops = leaves.map((l) => {
      const { _id, ...clean } = l as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await StaffLeaveModel.bulkWrite(ops, { ordered: false });
  }

  public saveStaffLeavesToDisk(leaves: StaffLeave[]): void {
    this.saveStaffLeaves(leaves).catch((err) => {
      console.error('[PersistentStorage] Error saving staff leaves to MongoDB:', err);
    });
  }

  // --- Staff Payroll ---

  public async loadStaffPayroll(): Promise<StaffPayrollRecord[]> {
    const docs = await StaffPayrollModel.find().sort({ year: -1, createdAt: -1 }).lean();
    return docs.map((d) => this.cleanDoc<StaffPayrollRecord>(d));
  }

  public async saveStaffPayroll(payroll: StaffPayrollRecord[]): Promise<void> {
    if (!Array.isArray(payroll) || payroll.length === 0) return;
    const ops = payroll.map((p) => {
      const { _id, ...clean } = p as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await StaffPayrollModel.bulkWrite(ops, { ordered: false });
  }

  public saveStaffPayrollToDisk(payroll: StaffPayrollRecord[]): void {
    this.saveStaffPayroll(payroll).catch((err) => {
      console.error('[PersistentStorage] Error saving staff payroll to MongoDB:', err);
    });
  }

  // --- Fees ---

  public async loadFeeStructures(): Promise<FeeStructure[]> {
    const docs = await FeeStructureModel.find().lean();
    return this.deduplicateById(docs.map((d) => this.cleanDoc<FeeStructure>(d)));
  }

  public async saveFeeStructures(structures: FeeStructure[]): Promise<void> {
    if (!Array.isArray(structures) || structures.length === 0) return;
    const ops = structures.map((s) => {
      const { _id, ...clean } = s as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await FeeStructureModel.bulkWrite(ops, { ordered: false });
  }

  public saveFeeStructuresToDisk(structures: FeeStructure[]): void {
    this.saveFeeStructures(structures).catch((err) => {
      console.error('[PersistentStorage] Error saving fee structures to MongoDB:', err);
    });
  }

  public async loadFeePayments(): Promise<FeePayment[]> {
    const docs = await FeePaymentModel.find().lean();
    return this.deduplicateById(docs.map((d) => this.cleanDoc<FeePayment>(d)));
  }

  public async saveFeePayments(payments: FeePayment[]): Promise<void> {
    if (!Array.isArray(payments) || payments.length === 0) return;
    const ops = payments.map((p) => {
      const { _id, ...clean } = p as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await FeePaymentModel.bulkWrite(ops, { ordered: false });
  }

  public saveFeePaymentsToDisk(payments: FeePayment[]): void {
    this.saveFeePayments(payments).catch((err) => {
      console.error('[PersistentStorage] Error saving fee payments to MongoDB:', err);
    });
  }

  public async loadFeeConfigurations(): Promise<ClassFeeConfiguration[]> {
    const docs = await ClassFeeConfigModel.find().lean();
    return this.deduplicateById(docs.map((d) => this.cleanDoc<ClassFeeConfiguration>(d)));
  }

  public async saveFeeConfigurations(configs: ClassFeeConfiguration[]): Promise<void> {
    if (!Array.isArray(configs) || configs.length === 0) return;
    const ops = configs.map((c) => {
      const { _id, ...clean } = c as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await ClassFeeConfigModel.bulkWrite(ops, { ordered: false });
  }

  public saveFeeConfigurationsToDisk(configs: ClassFeeConfiguration[]): void {
    this.saveFeeConfigurations(configs).catch((err) => {
      console.error('[PersistentStorage] Error saving fee configurations to MongoDB:', err);
    });
  }

  public async loadTransportSlabs(): Promise<TransportSlab[]> {
    const docs = await TransportSlabModel.find().lean();
    return this.deduplicateById(docs.map((d) => this.cleanDoc<TransportSlab>(d)));
  }

  public async saveTransportSlabs(slabs: TransportSlab[]): Promise<void> {
    if (!Array.isArray(slabs) || slabs.length === 0) return;
    const ops = slabs.map((s) => {
      const { _id, ...clean } = s as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await TransportSlabModel.bulkWrite(ops, { ordered: false });
  }

  public saveTransportSlabsToDisk(slabs: TransportSlab[]): void {
    this.saveTransportSlabs(slabs).catch((err) => {
      console.error('[PersistentStorage] Error saving transport slabs to MongoDB:', err);
    });
  }

  public async loadFeeLedgers(): Promise<FeeLedgerEntry[]> {
    const docs = await FeeLedgerModel.find().lean();
    return this.deduplicateById(docs.map((d) => this.cleanDoc<FeeLedgerEntry>(d)));
  }

  public async saveFeeLedgers(ledgers: FeeLedgerEntry[]): Promise<void> {
    if (!Array.isArray(ledgers) || ledgers.length === 0) return;
    const ops = ledgers.map((l) => {
      const { _id, ...clean } = l as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await FeeLedgerModel.bulkWrite(ops, { ordered: false });
  }

  public saveFeeLedgersToDisk(ledgers: FeeLedgerEntry[]): void {
    this.saveFeeLedgers(ledgers).catch((err) => {
      console.error('[PersistentStorage] Error saving fee ledgers to MongoDB:', err);
    });
  }

  // --- Exams ---

  public async loadExams(): Promise<Exam[]> {
    const docs = await ExamModel.find().lean();
    return docs.map((d) => this.cleanDoc<Exam>(d));
  }

  public async saveExams(examsList: Exam[]): Promise<void> {
    if (!Array.isArray(examsList) || examsList.length === 0) return;
    const ops = examsList.map((e) => {
      const { _id, ...clean } = e as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await ExamModel.bulkWrite(ops, { ordered: false });
  }

  public saveExamsToDisk(examsList: Exam[]): void {
    this.saveExams(examsList).catch((err) => {
      console.error('[PersistentStorage] Error saving exams to MongoDB:', err);
    });
  }

  public async deleteExam(id: string): Promise<void> {
    await ExamModel.deleteOne({ id });
    await ExamMarkModel.deleteMany({ examId: id });
    try {
      const { NoticeModel } = await import('../models/Notice');
      await NoticeModel.deleteMany({ id: { $in: [`notice-exam-${id}`, `notice-result-${id}`] } });
    } catch (e) {
      console.warn('[PersistentStorage] Error deleting exam notices from MongoDB:', e);
    }
  }

  public async loadExamMarks(): Promise<ExamMark[]> {
    const docs = await ExamMarkModel.find().lean();
    return docs.map((d) => this.cleanDoc<ExamMark>(d));
  }

  public async saveExamMarks(marks: ExamMark[]): Promise<void> {
    if (!Array.isArray(marks) || marks.length === 0) return;
    const ops = marks.map((m) => {
      const { _id, ...clean } = m as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await ExamMarkModel.bulkWrite(ops, { ordered: false });
  }

  public saveExamMarksToDisk(marks: ExamMark[]): void {
    this.saveExamMarks(marks).catch((err) => {
      console.error('[PersistentStorage] Error saving exam marks to MongoDB:', err);
    });
  }

  // --- Notices ---

  public async loadNotices(): Promise<Notice[]> {
    const docs = await NoticeModel.find().lean();
    return docs.map((d) => this.cleanDoc<Notice>(d));
  }

  public async saveNotices(noticesList: Notice[]): Promise<void> {
    if (!Array.isArray(noticesList) || noticesList.length === 0) return;
    const ops = noticesList.map((n) => {
      const { _id, ...clean } = n as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await NoticeModel.bulkWrite(ops, { ordered: false });
  }

  public async deleteNotice(id: string): Promise<boolean> {
    try {
      const res = await NoticeModel.deleteMany({ id });
      return (res.deletedCount || 0) > 0;
    } catch (err) {
      console.warn('[PersistentStorage] Error deleting notice from MongoDB:', err);
      return false;
    }
  }

  public async deduplicateNoticesInDb(): Promise<number> {
    try {
      const all = await NoticeModel.find().lean();
      const seenTitles = new Set<string>();
      const toDeleteIds: string[] = [];
      const sorted = (all as any[]).sort((a, b) => new Date(b.createdAt || b.publishDate || b.date || 0).getTime() - new Date(a.createdAt || a.publishDate || a.date || 0).getTime());

      for (const n of sorted) {
        const cleanTitle = (n.title || '').trim().toLowerCase();
        if (cleanTitle.includes('authoritative db verification notice') || cleanTitle.includes('unauthorized parent notice')) {
          toDeleteIds.push(n.id);
          continue;
        }
        if (
          cleanTitle.includes('annual sports meet 2026 scheduled') ||
          cleanTitle.includes('examination notice: cbse mid-term evaluation 2026') ||
          cleanTitle.includes('official results declared: cbse mid-term evaluation 2026')
        ) {
          if (seenTitles.has(cleanTitle)) {
            toDeleteIds.push(n.id);
            continue;
          }
          seenTitles.add(cleanTitle);
          continue;
        }
        if (cleanTitle) {
          if (seenTitles.has(cleanTitle)) {
            toDeleteIds.push(n.id);
            continue;
          }
          seenTitles.add(cleanTitle);
        }
      }

      if (toDeleteIds.length > 0) {
        await NoticeModel.deleteMany({ id: { $in: toDeleteIds } });
        console.log(`[PersistentStorage] Cleaned up ${toDeleteIds.length} duplicate test notices from MongoDB.`);
      }
      return toDeleteIds.length;
    } catch (err) {
      console.warn('[PersistentStorage] Error deduplicating notices in MongoDB:', err);
      return 0;
    }
  }

  public saveNoticesToDisk(noticesList: Notice[]): void {
    this.saveNotices(noticesList).catch((err) => {
      console.error('[PersistentStorage] Error saving notices to MongoDB:', err);
    });
  }

  // --- Homework ---

  public async loadHomework(): Promise<Homework[]> {
    const docs = await HomeworkModel.find().lean();
    return docs.map((d) => this.cleanDoc<Homework>(d));
  }

  public async saveHomework(hwList: Homework[]): Promise<void> {
    if (!Array.isArray(hwList) || hwList.length === 0) return;
    const ops = hwList.map((h) => {
      const { _id, ...clean } = h as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await HomeworkModel.bulkWrite(ops, { ordered: false });
  }

  public saveHomeworkToDisk(hwList: Homework[]): void {
    this.saveHomework(hwList).catch((err) => {
      console.error('[PersistentStorage] Error saving homework to MongoDB:', err);
    });
  }

  // --- Hostels ---

  public async loadHostels(): Promise<Hostel[]> {
    const docs = await HostelModel.find().lean();
    return docs.map((d) => this.cleanDoc<Hostel>(d));
  }

  public async saveHostels(list: Hostel[]): Promise<void> {
    if (!Array.isArray(list) || list.length === 0) return;
    const ops = list.map((h) => {
      const { _id, ...clean } = h as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await HostelModel.bulkWrite(ops, { ordered: false });
  }

  public saveHostelsToDisk(list: Hostel[]): void {
    this.saveHostels(list).catch((err) => {
      console.error('[PersistentStorage] Error saving hostels to MongoDB:', err);
    });
  }

  public async loadHostelRooms(): Promise<HostelRoom[]> {
    const docs = await HostelRoomModel.find().lean();
    return docs.map((d) => this.cleanDoc<HostelRoom>(d));
  }

  public async saveHostelRooms(list: HostelRoom[]): Promise<void> {
    if (!Array.isArray(list) || list.length === 0) return;
    const ops = list.map((r) => {
      const { _id, ...clean } = r as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await HostelRoomModel.bulkWrite(ops, { ordered: false });
  }

  public saveHostelRoomsToDisk(list: HostelRoom[]): void {
    this.saveHostelRooms(list).catch((err) => {
      console.error('[PersistentStorage] Error saving hostel rooms to MongoDB:', err);
    });
  }

  public async deleteHostel(id: string): Promise<void> {
    await HostelModel.deleteOne({ id });
    await HostelRoomModel.deleteMany({ hostelId: id });
  }

  public async deleteHostelRoom(id: string): Promise<void> {
    await HostelRoomModel.deleteOne({ id });
  }

  // --- Hostel Allocations ---

  public async loadHostelAllocations(): Promise<HostelAllocation[]> {
    const docs = await HostelAllocationModel.find().lean();
    return docs.map((d) => this.cleanDoc<HostelAllocation>(d));
  }

  public async saveHostelAllocations(list: HostelAllocation[]): Promise<void> {
    if (!Array.isArray(list) || list.length === 0) return;

    // 1. Sanitize in-memory list: ensure each (roomId, bedNumber) has at most ONE 'ACTIVE' allocation
    const activeBedSeen = new Set<string>();
    const activeStudentSeen = new Set<string>();

    // Process from end to beginning so most recent allocations retain ACTIVE status
    for (let i = list.length - 1; i >= 0; i--) {
      const a = list[i];
      if (a.status === 'ACTIVE') {
        const bedKey = `${a.roomId}:::${a.bedNumber}`;
        if (activeBedSeen.has(bedKey)) {
          a.status = 'VACATED';
          a.vacateDate = a.vacateDate || a.allocationDate || new Date().toISOString().substring(0, 10);
          a.remarks = a.remarks || 'Auto-vacated: newer active allocation exists for this bed';
        } else if (a.studentId && activeStudentSeen.has(a.studentId)) {
          a.status = 'TRANSFERRED';
          a.vacateDate = a.vacateDate || a.allocationDate || new Date().toISOString().substring(0, 10);
          a.remarks = a.remarks || 'Auto-transferred: student has newer active bed';
        } else {
          activeBedSeen.add(bedKey);
          if (a.studentId) activeStudentSeen.add(a.studentId);
        }
      }
    }

    // 2. Pre-deactivate any conflicting active allocations in MongoDB Atlas to honor unique partial index
    const activeItems = list.filter((a) => a.status === 'ACTIVE');
    for (const item of activeItems) {
      try {
        await HostelAllocationModel.updateMany(
          {
            roomId: item.roomId,
            bedNumber: item.bedNumber,
            status: 'ACTIVE',
            id: { $ne: item.id },
          },
          {
            $set: {
              status: 'VACATED',
              vacateDate: item.allocationDate || new Date().toISOString().substring(0, 10),
              remarks: 'Auto-vacated to prevent duplicate active bed booking',
            },
          }
        );
      } catch (err: any) {
        console.warn('[PersistentStorage] Notice deactivating conflicting hostel allocation:', err?.message);
      }
    }

    const ops = list.map((a) => {
      const { _id, ...clean } = a as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean },
          upsert: true,
        },
      };
    });

    try {
      await HostelAllocationModel.bulkWrite(ops, { ordered: false });
    } catch (err: any) {
      if (err.code === 11000 || err.name === 'MongoBulkWriteError') {
        console.warn('[PersistentStorage] Handled duplicate key during hostel allocations bulkWrite, auto-repairing...');
        for (const item of activeItems) {
          await HostelAllocationModel.updateMany(
            { roomId: item.roomId, bedNumber: item.bedNumber, status: 'ACTIVE', id: { $ne: item.id } },
            { $set: { status: 'VACATED', vacateDate: new Date().toISOString().substring(0, 10) } }
          ).catch(() => {});
        }
        await HostelAllocationModel.bulkWrite(ops, { ordered: false }).catch((retryErr) => {
          console.warn('[PersistentStorage] Second attempt bulkWrite notice:', retryErr?.message);
        });
      } else {
        throw err;
      }
    }
  }

  public saveHostelAllocationsToDisk(list: HostelAllocation[]): void {
    this.saveHostelAllocations(list).catch((err) => {
      console.error('[PersistentStorage] Error saving hostel allocations to MongoDB:', err);
    });
  }

  // --- Transport Vehicles & Routes ---

  public async loadVehicles(): Promise<TransportVehicle[]> {
    const docs = await TransportVehicleModel.find().lean();
    return docs.map((d) => this.cleanDoc<TransportVehicle>(d));
  }

  public async saveVehicle(vehicle: TransportVehicle): Promise<void> {
    const { _id, ...clean } = vehicle as any;
    try {
      await TransportVehicleModel.updateOne({ id: clean.id }, { $set: clean }, { upsert: true }).maxTimeMS(5000);
    } catch (err: any) {
      console.warn('[PersistentStorage] saveVehicle notice:', err?.message);
    }
  }

  public async deleteVehicle(id: string): Promise<void> {
    try {
      await TransportVehicleModel.deleteMany({
        $or: [
          { id },
          ...(mongoose.Types.ObjectId.isValid(id) ? [{ _id: new mongoose.Types.ObjectId(id) }] : []),
        ],
      }).maxTimeMS(10000);
      // Also unassign this vehicle from any routes
      await TransportRouteModel.updateMany(
        { vehicleId: id },
        { $set: { vehicleId: '', vehicleNumber: '', vehicleRegNumber: '', driverName: '', driverPhone: '' } }
      ).maxTimeMS(10000).catch(() => {});
    } catch (err: any) {
      console.warn('[PersistentStorage] deleteVehicle notice:', err?.message);
    }
  }

  public async saveVehicles(list: TransportVehicle[]): Promise<void> {
    if (!Array.isArray(list) || list.length === 0) return;
    const ops = list.map((v) => {
      const { _id, ...clean } = v as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await TransportVehicleModel.bulkWrite(ops, { ordered: false });
  }

  public saveVehiclesToDisk(list: TransportVehicle[]): void {
    this.saveVehicles(list).catch((err) => {
      console.error('[PersistentStorage] Error saving vehicles to MongoDB:', err);
    });
  }

  public async loadRoutes(): Promise<TransportRoute[]> {
    const docs = await TransportRouteModel.find().lean();
    return docs.map((d) => this.cleanDoc<TransportRoute>(d));
  }

  public async saveRoute(route: TransportRoute): Promise<void> {
    const { _id, ...clean } = route as any;
    try {
      await TransportRouteModel.updateOne({ id: clean.id }, { $set: clean }, { upsert: true }).maxTimeMS(5000);
    } catch (err: any) {
      console.warn('[PersistentStorage] saveRoute notice:', err?.message);
    }
  }

  public async deleteRoute(id: string): Promise<void> {
    try {
      await TransportRouteModel.deleteMany({
        $or: [
          { id },
          ...(mongoose.Types.ObjectId.isValid(id) ? [{ _id: new mongoose.Types.ObjectId(id) }] : []),
        ],
      }).maxTimeMS(10000);
    } catch (err: any) {
      console.warn('[PersistentStorage] deleteRoute notice:', err?.message);
    }
  }

  public async saveRoutes(list: TransportRoute[]): Promise<void> {
    if (!Array.isArray(list) || list.length === 0) return;
    const ops = list.map((r) => {
      const { _id, ...clean } = r as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await TransportRouteModel.bulkWrite(ops, { ordered: false });
  }

  public saveRoutesToDisk(list: TransportRoute[]): void {
    this.saveRoutes(list).catch((err) => {
      console.error('[PersistentStorage] Error saving routes to MongoDB:', err);
    });
  }

  // --- Audit Logs ---

  public async loadAuditLogs(): Promise<AuditLog[]> {
    const docs = await AuditLogModel.find().sort({ timestamp: -1 }).limit(500).lean();
    return docs.map((d) => this.cleanDoc<AuditLog>(d));
  }

  public async saveAuditLogs(logs: AuditLog[]): Promise<void> {
    if (!Array.isArray(logs) || logs.length === 0) return;
    const ops = logs.map((l) => {
      const { _id, ...clean } = l as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await AuditLogModel.bulkWrite(ops, { ordered: false });
  }

  public saveAuditLogsToDisk(logs: AuditLog[]): void {
    this.saveAuditLogs(logs).catch((err) => {
      console.error('[PersistentStorage] Error saving audit logs to MongoDB:', err);
    });
  }

  // --- Admin & Parent Accounts ---

  public async loadAdminAccounts(): Promise<AdminAccount[]> {
    const docs = await UserModel.find({ userType: 'ADMIN' }).lean();
    return docs.map((d) => this.cleanDoc<AdminAccount>(d));
  }

  public async saveAdminAccounts(admins: AdminAccount[]): Promise<void> {
    if (!Array.isArray(admins) || admins.length === 0) return;
    const ops = admins.map((a) => {
      const { _id, ...clean } = a as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: {
            $set: {
              ...clean,
              userType: 'ADMIN',
              status: clean.status || 'ACTIVE',
              loginEnabled: clean.loginEnabled !== false,
            },
          },
          upsert: true,
        },
      };
    });
    await UserModel.bulkWrite(ops, { ordered: false });
  }

  public saveAdminAccountsToDisk(admins: AdminAccount[]): void {
    this.saveAdminAccounts(admins).catch((err) => {
      console.error('[PersistentStorage] Error saving admin accounts to MongoDB:', err);
    });
  }

  public async deleteAdminAccount(id: string): Promise<void> {
    await UserModel.deleteOne({ userType: 'ADMIN', id });
  }

  public deleteAdminAccountFromDisk(id: string): void {
    this.deleteAdminAccount(id).catch((err) => {
      console.error('[PersistentStorage] Error deleting admin account from MongoDB:', err);
    });
  }

  public async loadParentAccounts(): Promise<ParentAccount[]> {
    const docs = await UserModel.find({ userType: 'PARENT' }).lean();
    return docs.map((d) => this.cleanDoc<ParentAccount>(d));
  }

  public async saveParentAccounts(parents: ParentAccount[]): Promise<void> {
    if (!Array.isArray(parents) || parents.length === 0) return;
    const ops = parents.map((p) => {
      const { _id, ...clean } = p as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: { $set: { ...clean, userType: 'PARENT' } },
          upsert: true,
        },
      };
    });
    await UserModel.bulkWrite(ops, { ordered: false });
  }

  public saveParentAccountsToDisk(parents: ParentAccount[]): void {
    this.saveParentAccounts(parents).catch((err) => {
      console.error('[PersistentStorage] Error saving parent accounts to MongoDB:', err);
    });
  }

  // --- Connection Resilience & Auto-Reconnect ---
  public async ensureConnected(): Promise<void> {
    if (mongoose.connection.readyState === 1) {
      try {
        if (mongoose.connection.db) {
          await mongoose.connection.db.command({ ping: 1 });
          await mongoService.ensureConnected().catch(() => {});
          return;
        }
      } catch {
        console.warn('[PersistentStorage] Connection ping failed, reconnecting...');
        try {
          await mongoose.disconnect();
        } catch {}
      }
    }
    const rawUri = process.env.MONGODB_URI;
    if (!rawUri) return;
    const cleanUri = sanitizeMongoUri(rawUri);
    try {
      if ((mongoose.connection.readyState as number) === 2) {
        let waited = 0;
        while ((mongoose.connection.readyState as number) === 2 && waited < 50) {
          await new Promise((r) => setTimeout(r, 100));
          waited++;
        }
        if ((mongoose.connection.readyState as number) === 1) {
          await mongoService.ensureConnected().catch(() => {});
          return;
        }
      }
      if (mongoose.connection.readyState === 0 || mongoose.connection.readyState === 3) {
        await mongoose.connect(cleanUri, {
          dbName: 'pds_school_erp',
          maxPoolSize: 20,
          minPoolSize: 2,
          maxIdleTimeMS: 45000,
          socketTimeoutMS: 45000,
          serverSelectionTimeoutMS: 10000,
          heartbeatFrequencyMS: 10000,
          autoIndex: false,
        });
        console.log('[PersistentStorage] Reconnected to MongoDB Atlas successfully.');
      }
      await mongoService.ensureConnected().catch(() => {});
    } catch (e: any) {
      console.warn('[PersistentStorage] ensureConnected reconnect failed:', e?.message);
    }
  }

  // --- Public Website Models ---

  public async loadFacilities(): Promise<any[]> {
    await this.ensureConnected();
    const docs = await FacilityModel.find().sort({ displayOrder: 1 }).lean();
    return docs.map((d) => this.cleanDoc(d));
  }

  public async saveFacilities(facilities: any[]): Promise<void> {
    await this.ensureConnected();
    if (!Array.isArray(facilities)) return;
    if (facilities.length === 0) {
      await FacilityModel.deleteMany({});
      return;
    }
    const currentIds = facilities.map((f) => f.id).filter(Boolean);
    if (currentIds.length > 0) {
      await FacilityModel.deleteMany({ id: { $nin: currentIds } });
    }
    const ops = facilities.map((f) => {
      const { _id, __v, ...clean } = f as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await FacilityModel.bulkWrite(ops, { ordered: false });
  }

  public saveFacilitiesToDisk(facilities: any[]): void {
    this.saveFacilities(facilities).catch((err) => {
      console.error('[PersistentStorage] Error saving facilities to MongoDB:', err);
    });
  }

  public async deleteFacility(id: string): Promise<boolean> {
    await this.ensureConnected();
    const res = await FacilityModel.deleteOne({ id });
    return res.deletedCount > 0;
  }

  public async loadGallery(): Promise<any[]> {
    await this.ensureConnected();
    const docs = await GalleryItemModel.find().sort({ displayOrder: 1 }).lean();
    return docs.map((d) => this.cleanDoc(d));
  }

  public async saveGallery(gallery: any[]): Promise<void> {
    await this.ensureConnected();
    if (!Array.isArray(gallery)) return;
    if (gallery.length === 0) {
      await GalleryItemModel.deleteMany({});
      return;
    }
    const currentIds = gallery.map((g) => g.id).filter(Boolean);
    if (currentIds.length > 0) {
      await GalleryItemModel.deleteMany({ id: { $nin: currentIds } });
    }
    const ops = gallery.map((g) => {
      const { _id, __v, ...clean } = g as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await GalleryItemModel.bulkWrite(ops, { ordered: false });
  }

  public saveGalleryToDisk(gallery: any[]): void {
    this.saveGallery(gallery).catch((err) => {
      console.error('[PersistentStorage] Error saving gallery to MongoDB:', err);
    });
  }

  public async deleteGalleryItem(id: string): Promise<boolean> {
    await this.ensureConnected();
    const res = await GalleryItemModel.deleteOne({ id });
    return res.deletedCount > 0;
  }

  public async loadAdmissionEnquiries(): Promise<any[]> {
    await this.ensureConnected();
    const docs = await AdmissionEnquiryModel.find().sort({ submittedAt: -1 }).lean();
    return docs.map((d) => this.cleanDoc(d));
  }

  public async saveAdmissionEnquiries(enquiries: any[]): Promise<void> {
    await this.ensureConnected();
    if (!Array.isArray(enquiries)) return;
    if (enquiries.length === 0) {
      await AdmissionEnquiryModel.deleteMany({});
      return;
    }
    const currentIds = enquiries.map((e) => e.id).filter(Boolean);
    if (currentIds.length > 0) {
      await AdmissionEnquiryModel.deleteMany({ id: { $nin: currentIds } });
    }
    const ops = enquiries.map((e) => {
      const { _id, __v, ...clean } = e as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await AdmissionEnquiryModel.bulkWrite(ops, { ordered: false });
  }

  public saveAdmissionEnquiriesToDisk(enquiries: any[]): void {
    this.saveAdmissionEnquiries(enquiries).catch((err) => {
      console.error('[PersistentStorage] Error saving admission enquiries to MongoDB:', err);
    });
  }

  public async deleteAdmissionEnquiry(id: string): Promise<boolean> {
    await this.ensureConnected();
    const res = await AdmissionEnquiryModel.deleteOne({ id });
    return res.deletedCount > 0;
  }

  public async loadHeroSlides(): Promise<any[]> {
    await this.ensureConnected();
    const docs = await HeroSlideModel.find().sort({ displayOrder: 1 }).lean();
    return docs.map((d) => this.cleanDoc(d));
  }

  public async saveHeroSlides(slides: any[]): Promise<void> {
    await this.ensureConnected();
    if (!Array.isArray(slides)) return;
    if (slides.length === 0) {
      await HeroSlideModel.deleteMany({});
      return;
    }
    const currentIds = slides.map((s) => s.id).filter(Boolean);
    if (currentIds.length > 0) {
      await HeroSlideModel.deleteMany({ id: { $nin: currentIds } });
    }
    const ops = slides.map((s) => {
      const { _id, __v, ...clean } = s as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await HeroSlideModel.bulkWrite(ops, { ordered: false });
  }

  public saveHeroSlidesToDisk(slides: any[]): void {
    this.saveHeroSlides(slides).catch((err) => {
      console.error('[PersistentStorage] Error saving hero slides to MongoDB:', err);
    });
  }

  public async deleteHeroSlide(id: string): Promise<boolean> {
    await this.ensureConnected();
    const res = await HeroSlideModel.deleteOne({ id });
    return res.deletedCount > 0;
  }

  public async loadLeadership(): Promise<any[]> {
    await this.ensureConnected();
    const docs = await LeadershipProfileModel.find().sort({ displayOrder: 1 }).lean();
    return docs.map((d) => this.cleanDoc(d));
  }

  public async saveLeadership(leadership: any[]): Promise<void> {
    await this.ensureConnected();
    if (!Array.isArray(leadership)) return;
    if (leadership.length === 0) {
      await LeadershipProfileModel.deleteMany({});
      return;
    }
    const currentIds = leadership.map((l) => l.id).filter(Boolean);
    if (currentIds.length > 0) {
      await LeadershipProfileModel.deleteMany({ id: { $nin: currentIds } });
    }
    const ops = leadership.map((l) => {
      const { _id, __v, ...clean } = l as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await LeadershipProfileModel.bulkWrite(ops, { ordered: false });
  }

  public saveLeadershipToDisk(leadership: any[]): void {
    this.saveLeadership(leadership).catch((err) => {
      console.error('[PersistentStorage] Error saving leadership to MongoDB:', err);
    });
  }

  public async deleteLeadership(id: string): Promise<boolean> {
    await this.ensureConnected();
    const res = await LeadershipProfileModel.deleteOne({ id });
    return res.deletedCount > 0;
  }

  public async loadEvents(): Promise<any[]> {
    await this.ensureConnected();
    let docs = await WebsiteEventModel.find().sort({ displayOrder: 1 }).lean();
    // Check legacy 'events' collection if website_events is currently empty
    if (!docs || docs.length === 0) {
      try {
        const legacyDocs = await mongoose.connection.collection('events').find().sort({ displayOrder: 1 }).toArray();
        if (legacyDocs && legacyDocs.length > 0) {
          docs = legacyDocs as any;
          // Migrate to website_events collection
          await WebsiteEventModel.insertMany(legacyDocs.map((d: any) => {
            const { _id, ...clean } = d;
            return clean;
          })).catch(() => {});
        }
      } catch {
        // ignore
      }
    }
    return (docs || []).map((d) => this.cleanDoc(d));
  }

  public async saveEvents(events: any[]): Promise<void> {
    await this.ensureConnected();
    if (!Array.isArray(events)) return;
    if (events.length === 0) {
      await WebsiteEventModel.deleteMany({});
      return;
    }
    const currentIds = events.map((e) => e.id).filter(Boolean);
    if (currentIds.length > 0) {
      await WebsiteEventModel.deleteMany({ id: { $nin: currentIds } });
    }
    const ops = events.map((e) => {
      const { _id, __v, ...clean } = e as any;
      return {
        updateOne: {
          filter: { id: clean.id },
          update: { $set: clean },
          upsert: true,
        },
      };
    });
    await WebsiteEventModel.bulkWrite(ops, { ordered: false });
  }

  public saveEventsToDisk(events: any[]): void {
    this.saveEvents(events).catch((err) => {
      console.error('[PersistentStorage] Error saving events to MongoDB:', err);
    });
  }

  public async deleteEvent(id: string): Promise<boolean> {
    await this.ensureConnected();
    const res = await WebsiteEventModel.deleteOne({ id });
    return res.deletedCount > 0;
  }

  public async loadWebsiteContent(): Promise<any> {
    await this.ensureConnected();
    const doc = await WebsiteContentModel.findOne({ singleRecord: true }).lean();
    if (doc) {
      return this.cleanDoc(doc);
    }
    const created = await WebsiteContentModel.create({
      singleRecord: true,
      aboutSchool: 'A premier educational institution dedicated to excellence in academics, character, and leadership.',
      vision: 'To foster visionary leaders grounded in values, curiosity, and global perspective.',
      visionStatement: 'To foster visionary leaders grounded in values, curiosity, and global perspective.',
      visionPoints: [
        'Academic excellence through holistic and inquiry-based pedagogy.',
        'Character building anchored in discipline, empathy, and integrity.',
        'Modern scientific acumen with traditional Indian moral values.'
      ],
      mission: 'To empower students through holistic education and rigorous scholarship.',
      missionStatement: 'To empower students through holistic education and rigorous scholarship.',
      missionPoints: [
        'State-of-the-art laboratory and digital classroom infrastructure.',
        'Continuous mentor-student guidance in a safe residential boarding environment.',
        'Affordable, accessible, high-caliber CBSE curriculum in Sheohar, Bihar.'
      ],
      chairmanMessage: 'Welcome to RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR. Our vision is to empower every child with knowledge, confidence, and leadership.',
      principalMessage: 'Education is the most powerful catalyst for institutional and societal transformation. We nurture every student with academic diligence and character.',
      academicsOverview: 'CBSE affiliated curriculum from Pre-Primary through Senior Secondary with experiential learning, smart classrooms, and individualized mentorship.',
      hostelOverview: 'Safe, disciplined, and comfortable residential hostel wings with modern amenities, nutritious dining, dedicated study hours, and 24x7 supervision.',
    });
    return this.cleanDoc(created);
  }

  public async saveWebsiteContent(content: any): Promise<void> {
    await this.ensureConnected();
    const { _id, ...clean } = content as any;
    await WebsiteContentModel.findOneAndUpdate(
      { singleRecord: true },
      { $set: { ...clean, singleRecord: true } },
      { upsert: true, returnDocument: 'after' }
    );
  }

  public saveWebsiteContentToDisk(content: any): void {
    this.saveWebsiteContent(content).catch((err) => {
      console.error('[PersistentStorage] Error saving website content to MongoDB:', err);
    });
  }
}

export const persistentStorage = new PersistentStorageManager();
