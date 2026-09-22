import fs from 'fs';
import path from 'path';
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
  TransportVehicle,
  TransportRoute,
  AuditLog,
} from '../../src/types/index.ts';
import {
  initialClasses,
  initialExamMarks,
  initialExams,
  initialFeePayments,
  initialFeeStructures,
  initialHomework,
  initialHostelRooms,
  initialHostels,
  initialNotices,
  initialRoutes,
  initialSchoolSettings,
  initialStaff,
  initialAttendance,
  initialStaffAttendance,
  initialStudents,
  initialStudyMaterials,
  initialSubjects,
  initialTimetable,
  initialVehicles,
  initialAuditLogs,
  initialAdminAccounts,
  initialFeeConfigurations,
  initialTransportSlabs,
  initialFeeLedgers,
} from '../../src/data/mockDatabase.ts';
import { mongoService } from '../db/mongo.ts';
import { r2StorageService } from './R2StorageService.ts';

const DATA_DIR = path.join(process.cwd(), 'data');
const STORAGE_DIR = path.join(DATA_DIR, 'storage');
const STUDENTS_FILE = path.join(DATA_DIR, 'students.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'schoolSettings.json');
const METADATA_FILE = path.join(DATA_DIR, 'fileMetadata.json');
const STUDY_MATERIALS_FILE = path.join(DATA_DIR, 'studyMaterials.json');

const STAFF_FILE = path.join(DATA_DIR, 'staff.json');
const CLASSES_FILE = path.join(DATA_DIR, 'classes.json');
const SUBJECTS_FILE = path.join(DATA_DIR, 'subjects.json');
const TIMETABLE_FILE = path.join(DATA_DIR, 'timetable.json');
const TIMETABLE_PERIODS_FILE = path.join(DATA_DIR, 'timetablePeriods.json');
const ATTENDANCE_FILE = path.join(DATA_DIR, 'attendance.json');
const STAFF_ATTENDANCE_FILE = path.join(DATA_DIR, 'staffAttendance.json');
const FEE_STRUCTURES_FILE = path.join(DATA_DIR, 'feeStructures.json');
const FEE_PAYMENTS_FILE = path.join(DATA_DIR, 'feePayments.json');
const FEE_CONFIGURATIONS_FILE = path.join(DATA_DIR, 'feeConfigurations.json');
const TRANSPORT_SLABS_FILE = path.join(DATA_DIR, 'transportSlabs.json');
const FEE_LEDGERS_FILE = path.join(DATA_DIR, 'feeLedgers.json');
const EXAMS_FILE = path.join(DATA_DIR, 'exams.json');
const EXAM_MARKS_FILE = path.join(DATA_DIR, 'examMarks.json');
const NOTICES_FILE = path.join(DATA_DIR, 'notices.json');
const HOMEWORK_FILE = path.join(DATA_DIR, 'homework.json');
const HOSTELS_FILE = path.join(DATA_DIR, 'hostels.json');
const HOSTEL_ROOMS_FILE = path.join(DATA_DIR, 'hostelRooms.json');
const VEHICLES_FILE = path.join(DATA_DIR, 'vehicles.json');
const ROUTES_FILE = path.join(DATA_DIR, 'routes.json');
const AUDIT_LOGS_FILE = path.join(DATA_DIR, 'auditLogs.json');
const ADMIN_ACCOUNTS_FILE = path.join(DATA_DIR, 'adminAccounts.json');
const PARENT_ACCOUNTS_FILE = path.join(DATA_DIR, 'parentAccounts.json');
const FACILITIES_FILE = path.join(DATA_DIR, 'facilities.json');
const GALLERY_FILE = path.join(DATA_DIR, 'gallery.json');
const ADMISSION_ENQUIRIES_FILE = path.join(DATA_DIR, 'admissionEnquiries.json');
const HERO_SLIDES_FILE = path.join(DATA_DIR, 'heroSlides.json');
const LEADERSHIP_FILE = path.join(DATA_DIR, 'leadership.json');
const EVENTS_FILE = path.join(DATA_DIR, 'events.json');
const WEBSITE_CONTENT_FILE = path.join(DATA_DIR, 'websiteContent.json');

class PersistentStorageManager {
  private inMemoryCache = new Map<string, { data: Buffer; contentType: string }>();
  private fileMetadataMap = new Map<string, R2FileMetadata>();
  private initialized = false;

  constructor() {
    this.ensureDirectories();
  }

  private ensureDirectories() {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      if (!fs.existsSync(STORAGE_DIR)) {
        fs.mkdirSync(STORAGE_DIR, { recursive: true });
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice creating storage directories:', err);
    }
  }

  public async initialize(): Promise<void> {
    if (this.initialized) return;
    this.ensureDirectories();

    // 1. Authoritative MongoDB connection initialization
    try {
      await mongoService.init();
    } catch (e: any) {
      console.warn('[PersistentStorage] MongoDB initialization note:', e?.message);
    }

    // 2. Load File Metadata into memory cache
    await this.loadFileMetadata();

    this.initialized = true;
    console.log(`[PersistentStorage] Initialized with ${this.fileMetadataMap.size} files tracked in metadata. MongoDB connected: ${mongoService.isConnected()}`);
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

  // --- Binary File Storage (Disk + In-Memory + MongoDB + Cloudflare R2) ---

  public async saveFile(
    fileKey: string,
    buffer: Buffer,
    contentType: string
  ): Promise<{ success: boolean; filePath: string }> {
    this.ensureDirectories();
    const sanitizedKey = fileKey.replace(/^\/+/, '');
    const diskPath = path.join(STORAGE_DIR, sanitizedKey);
    const diskDir = path.dirname(diskPath);

    // 1. In-memory fast cache
    this.inMemoryCache.set(fileKey, { data: buffer, contentType });

    // 2. Persist to local disk
    try {
      if (!fs.existsSync(diskDir)) {
        fs.mkdirSync(diskDir, { recursive: true });
      }
      fs.writeFileSync(diskPath, buffer);
    } catch (err) {
      console.error(`[PersistentStorage] Error writing file to disk (${diskPath}):`, err);
    }

    // 3. Persist to MongoDB if connected
    if (mongoService.isConnected()) {
      mongoService.saveFileBinary(fileKey, buffer, contentType).catch((e) => {
        console.warn(`[PersistentStorage] Async MongoDB binary save note for ${fileKey}:`, e?.message);
      });
    }

    // 4. Also upload to live Cloudflare R2 if configured
    if (r2StorageService.isConfigured) {
      try {
        await r2StorageService.uploadObjectBuffer(fileKey, buffer, contentType);
      } catch (e: any) {
        console.warn(`[PersistentStorage] Notice uploading to Cloudflare R2 for ${fileKey}:`, e?.message);
      }
    }

    return { success: true, filePath: diskPath };
  }

  public async getFile(
    fileKey: string
  ): Promise<{ data: Buffer; contentType: string } | null> {
    if (!fileKey || typeof fileKey !== 'string') return null;

    // 1. Check in-memory fast cache
    const mem = this.inMemoryCache.get(fileKey);
    if (mem) {
      return mem;
    }

    // 2. If live Cloudflare R2 is configured, try fetching directly
    if (r2StorageService.isConfigured) {
      try {
        const r2Item = await r2StorageService.getObjectBuffer(fileKey);
        if (r2Item && r2Item.buffer && r2Item.buffer.length > 0) {
          this.inMemoryCache.set(fileKey, { data: r2Item.buffer, contentType: r2Item.contentType });
          // Save a copy to local disk for fast subsequent serving
          const sanitizedKey = fileKey.replace(/^\/+/, '');
          const diskPath = path.join(STORAGE_DIR, sanitizedKey);
          const diskDir = path.dirname(diskPath);
          if (!fs.existsSync(diskDir)) fs.mkdirSync(diskDir, { recursive: true });
          fs.writeFileSync(diskPath, r2Item.buffer);
          return { data: r2Item.buffer, contentType: r2Item.contentType };
        }
      } catch (err) {
        // Fall through to disk / MongoDB
      }
    }

    // 3. Check local disk storage
    try {
      const sanitizedKey = fileKey.replace(/^\/+/, '');
      const diskPath = path.join(STORAGE_DIR, sanitizedKey);
      if (fs.existsSync(diskPath)) {
        const data = fs.readFileSync(diskPath);
        // Determine content type from metadata or extension
        const meta = this.fileMetadataMap.get(fileKey);
        let contentType = meta?.contentType;
        if (!contentType) {
          if (fileKey.endsWith('.png')) contentType = 'image/png';
          else if (fileKey.endsWith('.jpg') || fileKey.endsWith('.jpeg')) contentType = 'image/jpeg';
          else if (fileKey.endsWith('.webp')) contentType = 'image/webp';
          else if (fileKey.endsWith('.svg')) contentType = 'image/svg+xml';
          else if (fileKey.endsWith('.pdf')) contentType = 'application/pdf';
          else contentType = 'application/octet-stream';
        }
        this.inMemoryCache.set(fileKey, { data, contentType });
        return { data, contentType };
      }
    } catch (err) {
      console.warn(`[PersistentStorage] Notice reading file from disk (${fileKey}):`, err);
    }

    // 4. Check MongoDB binary collection
    if (mongoService.isConnected()) {
      try {
        const mongoBin = await mongoService.getFileBinary(fileKey);
        if (mongoBin && mongoBin.buffer) {
          this.inMemoryCache.set(fileKey, { data: mongoBin.buffer, contentType: mongoBin.contentType });
          return { data: mongoBin.buffer, contentType: mongoBin.contentType };
        }
      } catch (err) {
        // Continue
      }
    }

    return null;
  }

  public async deleteFile(fileKey: string): Promise<boolean> {
    // 1. Remove from in-memory cache
    this.inMemoryCache.delete(fileKey);

    // 2. Remove from local disk
    try {
      const sanitizedKey = fileKey.replace(/^\/+/, '');
      const diskPath = path.join(STORAGE_DIR, sanitizedKey);
      if (fs.existsSync(diskPath)) {
        fs.unlinkSync(diskPath);
      }
    } catch (err) {
      console.warn(`[PersistentStorage] Notice deleting file from disk:`, err);
    }

    // 3. Remove from MongoDB
    if (mongoService.isConnected()) {
      mongoService.deleteFileBinary(fileKey).catch(() => {});
      mongoService.deleteFileMetadata(fileKey).catch(() => {});
    }

    // 4. Remove from file metadata map & file
    await this.deleteFileMetadata(fileKey);

    // 5. Delete from Cloudflare R2
    if (r2StorageService.isConfigured) {
      r2StorageService.deleteObject(fileKey).catch(() => {});
    }

    return true;
  }

  // --- File Metadata Management ---

  private async loadFileMetadata(): Promise<void> {
    // Try MongoDB first if connected
    if (mongoService.isConnected()) {
      try {
        const mongoList = await mongoService.getAllFileMetadata();
        if (Array.isArray(mongoList) && mongoList.length > 0) {
          mongoList.forEach((m) => this.fileMetadataMap.set(m.fileKey, m));
          this.saveMetadataToDisk();
          return;
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice querying MongoDB file metadata:', err);
      }
    }

    // Otherwise load from local JSON file
    try {
      if (fs.existsSync(METADATA_FILE)) {
        const raw = fs.readFileSync(METADATA_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          parsed.forEach((m: R2FileMetadata) => this.fileMetadataMap.set(m.fileKey, m));
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading fileMetadata.json:', err);
    }
  }

  private saveMetadataToDisk(): void {
    try {
      const list = Array.from(this.fileMetadataMap.values());
      fs.writeFileSync(METADATA_FILE, JSON.stringify(list, null, 2), 'utf-8');
    } catch (err) {
      console.error('[PersistentStorage] Error writing fileMetadata.json:', err);
    }
  }

  public async saveFileMetadata(meta: R2FileMetadata): Promise<void> {
    this.fileMetadataMap.set(meta.fileKey, meta);
    this.saveMetadataToDisk();

    if (mongoService.isConnected()) {
      mongoService.saveFileMetadata(meta).catch((e) => {
        console.warn('[PersistentStorage] Async MongoDB metadata save note:', e?.message);
      });
    }
  }

  public async deleteFileMetadata(fileKey: string): Promise<boolean> {
    const removed = this.fileMetadataMap.delete(fileKey);
    this.saveMetadataToDisk();

    if (mongoService.isConnected()) {
      mongoService.deleteFileMetadata(fileKey).catch(() => {});
    }
    return removed;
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

  // --- Student Records Persistence ---

  public async loadStudents(): Promise<Student[]> {
    this.ensureDirectories();

    // 1. Try MongoDB first if connected
    if (mongoService.isConnected()) {
      try {
        const mongoStudents = await mongoService.getStudents();
        if (Array.isArray(mongoStudents)) {
          if (mongoStudents.length > 0) {
            console.log(`[PersistentStorage] Loaded ${mongoStudents.length} students from MongoDB.`);
            this.saveStudentsToDisk(mongoStudents, false);
            return mongoStudents;
          }
          if (fs.existsSync(STUDENTS_FILE)) {
            const raw = fs.readFileSync(STUDENTS_FILE, 'utf-8');
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              if (parsed.length > 0) {
                mongoService.saveAllStudents(parsed).catch(() => {});
              }
              return parsed;
            }
          }
          return [];
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice loading students from MongoDB:', err);
      }
    }

    // 2. Try local disk students.json
    try {
      if (fs.existsSync(STUDENTS_FILE)) {
        const raw = fs.readFileSync(STUDENTS_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          console.log(`[PersistentStorage] Loaded ${parsed.length} students from local disk.`);
          if (mongoService.isConnected() && parsed.length > 0) {
            mongoService.saveAllStudents(parsed).catch(() => {});
          }
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading students.json:', err);
    }

    // 3. Fallback to initial students & seed disk (fresh bootstrap only)
    console.log(`[PersistentStorage] Initializing ${initialStudents.length} students from seed data.`);
    this.saveStudentsToDisk(initialStudents, true);
    return [...initialStudents];
  }

  public saveStudentsToDisk(students: Student[], syncToMongo = true): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(STUDENTS_FILE, JSON.stringify(students, null, 2), 'utf-8');
      if (syncToMongo && mongoService.isConnected()) {
        mongoService.saveAllStudents(students).catch(() => {});
      }
    } catch (err) {
      console.error('[PersistentStorage] Error writing students.json:', err);
    }
  }

  // --- School Settings Persistence ---

  public async loadSchoolSettings(): Promise<SchoolSettings> {
    this.ensureDirectories();

    // 1. Try MongoDB first
    if (mongoService.isConnected()) {
      try {
        const dbSettings = await mongoService.getSchoolSettings();
        if (dbSettings && dbSettings.schoolName) {
          if (dbSettings.schoolName === 'Hacked School Name') {
            dbSettings.schoolName = 'RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR';
            mongoService.saveSchoolSettings(dbSettings).catch(() => {});
          }
          console.log(`[PersistentStorage] Loaded school settings from MongoDB (${dbSettings.schoolName}).`);
          this.saveSchoolSettingsToDisk(dbSettings);
          return dbSettings;
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice loading school settings from MongoDB:', err);
      }
    }

    // 2. Try local disk schoolSettings.json
    try {
      if (fs.existsSync(SETTINGS_FILE)) {
        const raw = fs.readFileSync(SETTINGS_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (parsed && parsed.schoolName) {
          console.log(`[PersistentStorage] Loaded school settings from local disk.`);
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading schoolSettings.json:', err);
    }

    // 3. Fallback to initial settings & save
    this.saveSchoolSettingsToDisk(initialSchoolSettings);
    if (mongoService.isConnected()) {
      mongoService.saveSchoolSettings(initialSchoolSettings).catch(() => {});
    }
    return { ...initialSchoolSettings };
  }

  public saveSchoolSettingsToDisk(settings: SchoolSettings): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2), 'utf-8');
    } catch (err) {
      console.error('[PersistentStorage] Error writing schoolSettings.json:', err);
    }
  }

  // --- Study Materials Persistence ---

  public async loadStudyMaterials(): Promise<StudyMaterial[]> {
    this.ensureDirectories();

    if (mongoService.isConnected()) {
      try {
        const dbMaterials = await mongoService.getStudyMaterials();
        if (Array.isArray(dbMaterials) && dbMaterials.length > 0) {
          this.saveStudyMaterialsToDisk(dbMaterials);
          return dbMaterials;
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice querying study materials from MongoDB:', err);
      }
    }

    try {
      if (fs.existsSync(STUDY_MATERIALS_FILE)) {
        const raw = fs.readFileSync(STUDY_MATERIALS_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading studyMaterials.json:', err);
    }

    this.saveStudyMaterialsToDisk(initialStudyMaterials);
    return [...initialStudyMaterials];
  }

  public saveStudyMaterialsToDisk(materials: StudyMaterial[]): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(STUDY_MATERIALS_FILE, JSON.stringify(materials, null, 2), 'utf-8');
      if (mongoService.isConnected()) {
        mongoService.saveAllStudyMaterials(materials).catch(() => {});
      }
    } catch (err) {
      console.error('[PersistentStorage] Error writing studyMaterials.json:', err);
    }
  }

  // --- Teachers & Staff Persistence ---
  public async loadStaff(): Promise<TeacherStaff[]> {
    this.ensureDirectories();
    if (mongoService.isConnected()) {
      try {
        const dbStaff = await mongoService.getStaff();
        if (Array.isArray(dbStaff) && dbStaff.length > 0) {
          this.saveStaffToDisk(dbStaff, false);
          return dbStaff;
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice querying staff from MongoDB:', err);
      }
    }
    try {
      if (fs.existsSync(STAFF_FILE)) {
        const raw = fs.readFileSync(STAFF_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading staff.json:', err);
    }
    this.saveStaffToDisk(initialStaff);
    return [...initialStaff];
  }

  public saveStaffToDisk(staffList: TeacherStaff[], syncToMongo = true): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(STAFF_FILE, JSON.stringify(staffList, null, 2), 'utf-8');
      if (syncToMongo && mongoService.isConnected()) {
        mongoService.saveAllStaff(staffList).catch(() => {});
      }
    } catch (err) {
      console.error('[PersistentStorage] Error writing staff.json:', err);
    }
  }

  // --- Classes & Sections Persistence ---
  public async loadClasses(): Promise<AcademicClass[]> {
    this.ensureDirectories();
    if (mongoService.isConnected()) {
      try {
        const dbClasses = await mongoService.getClasses();
        if (Array.isArray(dbClasses) && dbClasses.length > 0) {
          this.saveClassesToDisk(dbClasses, false);
          return dbClasses;
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice querying classes from MongoDB:', err);
      }
    }
    try {
      if (fs.existsSync(CLASSES_FILE)) {
        const raw = fs.readFileSync(CLASSES_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading classes.json:', err);
    }
    this.saveClassesToDisk(initialClasses);
    return [...initialClasses];
  }

  public saveClassesToDisk(classesList: AcademicClass[], syncToMongo = true): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(CLASSES_FILE, JSON.stringify(classesList, null, 2), 'utf-8');
      if (syncToMongo && mongoService.isConnected()) {
        mongoService.saveAllClasses(classesList).catch(() => {});
      }
    } catch (err) {
      console.error('[PersistentStorage] Error writing classes.json:', err);
    }
  }

  // --- Subjects Persistence ---
  public async loadSubjects(): Promise<Subject[]> {
    this.ensureDirectories();
    if (mongoService.isConnected()) {
      try {
        const dbSubjects = await mongoService.getSubjects();
        if (Array.isArray(dbSubjects) && dbSubjects.length > 0) {
          this.saveSubjectsToDisk(dbSubjects, false);
          return dbSubjects;
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice querying subjects from MongoDB:', err);
      }
    }
    try {
      if (fs.existsSync(SUBJECTS_FILE)) {
        const raw = fs.readFileSync(SUBJECTS_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading subjects.json:', err);
    }
    this.saveSubjectsToDisk(initialSubjects);
    return [...initialSubjects];
  }

  public saveSubjectsToDisk(subjectsList: Subject[], syncToMongo = true): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(SUBJECTS_FILE, JSON.stringify(subjectsList, null, 2), 'utf-8');
      if (syncToMongo && mongoService.isConnected()) {
        mongoService.saveAllSubjects(subjectsList).catch(() => {});
      }
    } catch (err) {
      console.error('[PersistentStorage] Error writing subjects.json:', err);
    }
  }

  // --- Timetable Persistence ---
  public async loadTimetable(): Promise<TimetableSlot[]> {
    this.ensureDirectories();
    if (mongoService.isConnected()) {
      try {
        const dbTimetable = await mongoService.getTimetable();
        if (Array.isArray(dbTimetable)) {
          if (dbTimetable.length > 0) {
            this.saveTimetableToDisk(dbTimetable, false);
            return dbTimetable;
          }
          if (fs.existsSync(TIMETABLE_FILE)) {
            const raw = fs.readFileSync(TIMETABLE_FILE, 'utf-8');
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              if (parsed.length > 0) {
                mongoService.saveAllTimetable(parsed).catch(() => {});
              }
              return parsed;
            }
          }
          return [];
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice querying timetable from MongoDB:', err);
      }
    }
    try {
      if (fs.existsSync(TIMETABLE_FILE)) {
        const raw = fs.readFileSync(TIMETABLE_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading timetable.json:', err);
    }
    this.saveTimetableToDisk(initialTimetable, true);
    return [...initialTimetable];
  }

  public saveTimetableToDisk(slots: TimetableSlot[], syncToMongo = true): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(TIMETABLE_FILE, JSON.stringify(slots, null, 2), 'utf-8');
      if (syncToMongo && mongoService.isConnected()) {
        mongoService.saveAllTimetable(slots).catch(() => {});
      }
    } catch (err) {
      console.error('[PersistentStorage] Error writing timetable.json:', err);
    }
  }

  public async saveTimetableAsync(slots: TimetableSlot[], syncToMongo = true): Promise<boolean> {
    try {
      this.ensureDirectories();
      fs.writeFileSync(TIMETABLE_FILE, JSON.stringify(slots, null, 2), 'utf-8');
      if (syncToMongo && mongoService.isConnected()) {
        return await mongoService.saveAllTimetable(slots);
      }
      return true;
    } catch (err) {
      console.error('[PersistentStorage] Error writing timetable.json:', err);
      return false;
    }
  }

  // --- Timetable Periods Persistence ---
  public async loadTimetablePeriods(): Promise<TimetablePeriodConfig[]> {
    this.ensureDirectories();
    if (mongoService.isConnected()) {
      try {
        const dbPeriods = await mongoService.getTimetablePeriods();
        if (Array.isArray(dbPeriods) && dbPeriods.length > 0) {
          this.saveTimetablePeriodsToDisk(dbPeriods, false);
          return dbPeriods;
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice querying timetable periods from MongoDB:', err);
      }
    }
    try {
      if (fs.existsSync(TIMETABLE_PERIODS_FILE)) {
        const raw = fs.readFileSync(TIMETABLE_PERIODS_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading timetablePeriods.json:', err);
    }
    const defaultPeriods: TimetablePeriodConfig[] = [
      { periodNumber: 1, name: 'Period 1', startTime: '08:30', endTime: '09:15', isBreak: false },
      { periodNumber: 2, name: 'Period 2', startTime: '09:15', endTime: '10:00', isBreak: false },
      { periodNumber: 3, name: 'Period 3', startTime: '10:00', endTime: '10:45', isBreak: false },
      { periodNumber: 4, name: 'Recess', startTime: '10:45', endTime: '11:15', isBreak: true, breakType: 'RECESS' },
      { periodNumber: 5, name: 'Period 4', startTime: '11:15', endTime: '12:00', isBreak: false },
      { periodNumber: 6, name: 'Period 5', startTime: '12:00', endTime: '12:45', isBreak: false },
      { periodNumber: 7, name: 'Period 6', startTime: '12:45', endTime: '13:30', isBreak: false },
      { periodNumber: 8, name: 'Period 7', startTime: '13:30', endTime: '14:15', isBreak: false },
    ];
    this.saveTimetablePeriodsToDisk(defaultPeriods);
    return defaultPeriods;
  }

  public saveTimetablePeriodsToDisk(periods: TimetablePeriodConfig[], syncToMongo = true): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(TIMETABLE_PERIODS_FILE, JSON.stringify(periods, null, 2), 'utf-8');
      if (syncToMongo && mongoService.isConnected()) {
        mongoService.saveAllTimetablePeriods(periods).catch(() => {});
      }
    } catch (err) {
      console.error('[PersistentStorage] Error writing timetablePeriods.json:', err);
    }
  }

  // --- Student Attendance Persistence ---
  public async loadAttendance(): Promise<AttendanceRecord[]> {
    this.ensureDirectories();
    if (mongoService.isConnected()) {
      try {
        const dbAttendance = await mongoService.getAttendance();
        if (Array.isArray(dbAttendance) && dbAttendance.length > 0) {
          this.saveAttendanceToDisk(dbAttendance, false);
          return dbAttendance;
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice querying attendance from MongoDB:', err);
      }
    }
    try {
      if (fs.existsSync(ATTENDANCE_FILE)) {
        const raw = fs.readFileSync(ATTENDANCE_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading attendance.json:', err);
    }
    this.saveAttendanceToDisk(initialAttendance);
    return [...initialAttendance];
  }

  public saveAttendanceToDisk(records: AttendanceRecord[], syncToMongo = true): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(ATTENDANCE_FILE, JSON.stringify(records, null, 2), 'utf-8');
      if (syncToMongo && mongoService.isConnected()) {
        mongoService.saveAllAttendance(records).catch(() => {});
      }
    } catch (err) {
      console.error('[PersistentStorage] Error writing attendance.json:', err);
    }
  }

  // --- Staff Attendance Persistence ---
  public async loadStaffAttendance(): Promise<StaffAttendanceRecord[]> {
    this.ensureDirectories();
    if (mongoService.isConnected()) {
      try {
        const dbStaffAtt = await mongoService.getStaffAttendance();
        if (Array.isArray(dbStaffAtt) && dbStaffAtt.length > 0) {
          this.saveStaffAttendanceToDisk(dbStaffAtt, false);
          return dbStaffAtt;
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice querying staff attendance from MongoDB:', err);
      }
    }
    try {
      if (fs.existsSync(STAFF_ATTENDANCE_FILE)) {
        const raw = fs.readFileSync(STAFF_ATTENDANCE_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading staffAttendance.json:', err);
    }
    this.saveStaffAttendanceToDisk(initialStaffAttendance);
    return [...initialStaffAttendance];
  }

  public saveStaffAttendanceToDisk(records: StaffAttendanceRecord[], syncToMongo = true): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(STAFF_ATTENDANCE_FILE, JSON.stringify(records, null, 2), 'utf-8');
      if (syncToMongo && mongoService.isConnected()) {
        mongoService.saveAllStaffAttendance(records).catch(() => {});
      }
    } catch (err) {
      console.error('[PersistentStorage] Error writing staffAttendance.json:', err);
    }
  }

  // --- Fee Structures Persistence ---
  public async loadFeeStructures(): Promise<FeeStructure[]> {
    this.ensureDirectories();
    if (mongoService.isConnected()) {
      try {
        const dbFees = await mongoService.getFeeStructures();
        if (Array.isArray(dbFees) && dbFees.length > 0) {
          this.saveFeeStructuresToDisk(dbFees, false);
          return dbFees;
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice querying fee structures from MongoDB:', err);
      }
    }
    try {
      if (fs.existsSync(FEE_STRUCTURES_FILE)) {
        const raw = fs.readFileSync(FEE_STRUCTURES_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading feeStructures.json:', err);
    }
    this.saveFeeStructuresToDisk(initialFeeStructures);
    return [...initialFeeStructures];
  }

  public saveFeeStructuresToDisk(structures: FeeStructure[], syncToMongo = true): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(FEE_STRUCTURES_FILE, JSON.stringify(structures, null, 2), 'utf-8');
      if (syncToMongo && mongoService.isConnected()) {
        mongoService.saveAllFeeStructures(structures).catch(() => {});
      }
    } catch (err) {
      console.error('[PersistentStorage] Error writing feeStructures.json:', err);
    }
  }

  // --- Fee Payments Persistence ---
  public async loadFeePayments(): Promise<FeePayment[]> {
    this.ensureDirectories();
    if (mongoService.isConnected()) {
      try {
        const dbPayments = await mongoService.getFeePayments();
        if (Array.isArray(dbPayments) && dbPayments.length > 0) {
          this.saveFeePaymentsToDisk(dbPayments, false);
          return dbPayments;
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice querying fee payments from MongoDB:', err);
      }
    }
    try {
      if (fs.existsSync(FEE_PAYMENTS_FILE)) {
        const raw = fs.readFileSync(FEE_PAYMENTS_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading feePayments.json:', err);
    }
    this.saveFeePaymentsToDisk(initialFeePayments);
    return [...initialFeePayments];
  }

  public saveFeePaymentsToDisk(payments: FeePayment[], syncToMongo = true): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(FEE_PAYMENTS_FILE, JSON.stringify(payments, null, 2), 'utf-8');
      if (syncToMongo && mongoService.isConnected()) {
        mongoService.saveAllFeePayments(payments).catch(() => {});
      }
    } catch (err) {
      console.error('[PersistentStorage] Error writing feePayments.json:', err);
    }
  }

  // --- Class Fee Configurations Persistence ---
  public async loadFeeConfigurations(): Promise<ClassFeeConfiguration[]> {
    this.ensureDirectories();
    if (mongoService.isConnected()) {
      try {
        const dbConfigs = await mongoService.getFeeConfigurations();
        if (Array.isArray(dbConfigs) && dbConfigs.length > 0) {
          this.saveFeeConfigurationsToDisk(dbConfigs, false);
          return dbConfigs;
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice querying fee configurations from MongoDB:', err);
      }
    }
    try {
      if (fs.existsSync(FEE_CONFIGURATIONS_FILE)) {
        const raw = fs.readFileSync(FEE_CONFIGURATIONS_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading feeConfigurations.json:', err);
    }
    this.saveFeeConfigurationsToDisk(initialFeeConfigurations);
    return [...initialFeeConfigurations];
  }

  public saveFeeConfigurationsToDisk(configs: ClassFeeConfiguration[], syncToMongo = true): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(FEE_CONFIGURATIONS_FILE, JSON.stringify(configs, null, 2), 'utf-8');
      if (syncToMongo && mongoService.isConnected()) {
        mongoService.saveAllFeeConfigurations(configs).catch(() => {});
      }
    } catch (err) {
      console.error('[PersistentStorage] Error writing feeConfigurations.json:', err);
    }
  }

  // --- Transport Slabs Persistence ---
  public async loadTransportSlabs(): Promise<TransportSlab[]> {
    this.ensureDirectories();
    if (mongoService.isConnected()) {
      try {
        const dbSlabs = await mongoService.getTransportSlabs();
        if (Array.isArray(dbSlabs) && dbSlabs.length > 0) {
          this.saveTransportSlabsToDisk(dbSlabs, false);
          return dbSlabs;
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice querying transport slabs from MongoDB:', err);
      }
    }
    try {
      if (fs.existsSync(TRANSPORT_SLABS_FILE)) {
        const raw = fs.readFileSync(TRANSPORT_SLABS_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading transportSlabs.json:', err);
    }
    this.saveTransportSlabsToDisk(initialTransportSlabs);
    return [...initialTransportSlabs];
  }

  public saveTransportSlabsToDisk(slabs: TransportSlab[], syncToMongo = true): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(TRANSPORT_SLABS_FILE, JSON.stringify(slabs, null, 2), 'utf-8');
      if (syncToMongo && mongoService.isConnected()) {
        mongoService.saveAllTransportSlabs(slabs).catch(() => {});
      }
    } catch (err) {
      console.error('[PersistentStorage] Error writing transportSlabs.json:', err);
    }
  }

  // --- Fee Ledgers Persistence ---
  public async loadFeeLedgers(): Promise<FeeLedgerEntry[]> {
    this.ensureDirectories();
    if (mongoService.isConnected()) {
      try {
        const dbLedgers = await mongoService.getFeeLedgers();
        if (Array.isArray(dbLedgers) && dbLedgers.length > 0) {
          const cleanLedgers = this.deduplicateById(dbLedgers);
          this.saveFeeLedgersToDisk(cleanLedgers, false);
          return cleanLedgers;
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice querying fee ledgers from MongoDB:', err);
      }
    }
    try {
      if (fs.existsSync(FEE_LEDGERS_FILE)) {
        const raw = fs.readFileSync(FEE_LEDGERS_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return this.deduplicateById(parsed);
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading feeLedgers.json:', err);
    }
    this.saveFeeLedgersToDisk(initialFeeLedgers);
    return [...initialFeeLedgers];
  }

  public saveFeeLedgersToDisk(ledgers: FeeLedgerEntry[], syncToMongo = true): void {
    try {
      this.ensureDirectories();
      const cleanLedgers = this.deduplicateById(ledgers);
      fs.writeFileSync(FEE_LEDGERS_FILE, JSON.stringify(cleanLedgers, null, 2), 'utf-8');
      if (syncToMongo && mongoService.isConnected()) {
        mongoService.saveAllFeeLedgers(cleanLedgers).catch(() => {});
      }
    } catch (err) {
      console.error('[PersistentStorage] Error writing feeLedgers.json:', err);
    }
  }

  // --- Exams Persistence ---
  public async loadExams(): Promise<Exam[]> {
    this.ensureDirectories();
    if (mongoService.isConnected()) {
      try {
        const dbExams = await mongoService.getExams();
        if (Array.isArray(dbExams) && dbExams.length > 0) {
          this.saveExamsToDisk(dbExams, false);
          return dbExams;
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice querying exams from MongoDB:', err);
      }
    }
    try {
      if (fs.existsSync(EXAMS_FILE)) {
        const raw = fs.readFileSync(EXAMS_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading exams.json:', err);
    }
    this.saveExamsToDisk(initialExams);
    return [...initialExams];
  }

  public saveExamsToDisk(examsList: Exam[], syncToMongo = true): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(EXAMS_FILE, JSON.stringify(examsList, null, 2), 'utf-8');
      if (syncToMongo && mongoService.isConnected()) {
        mongoService.saveAllExams(examsList).catch(() => {});
      }
    } catch (err) {
      console.error('[PersistentStorage] Error writing exams.json:', err);
    }
  }

  // --- Exam Marks Results Persistence ---
  public async loadExamMarks(): Promise<ExamMark[]> {
    this.ensureDirectories();
    if (mongoService.isConnected()) {
      try {
        const dbMarks = await mongoService.getExamMarks();
        if (Array.isArray(dbMarks) && dbMarks.length > 0) {
          this.saveExamMarksToDisk(dbMarks, false);
          return dbMarks;
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice querying exam marks from MongoDB:', err);
      }
    }
    try {
      if (fs.existsSync(EXAM_MARKS_FILE)) {
        const raw = fs.readFileSync(EXAM_MARKS_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading examMarks.json:', err);
    }
    this.saveExamMarksToDisk(initialExamMarks);
    return [...initialExamMarks];
  }

  public saveExamMarksToDisk(marks: ExamMark[], syncToMongo = true): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(EXAM_MARKS_FILE, JSON.stringify(marks, null, 2), 'utf-8');
      if (syncToMongo && mongoService.isConnected()) {
        mongoService.saveAllExamMarks(marks).catch(() => {});
      }
    } catch (err) {
      console.error('[PersistentStorage] Error writing examMarks.json:', err);
    }
  }

  // --- Notices Persistence ---
  public async loadNotices(): Promise<Notice[]> {
    this.ensureDirectories();
    if (mongoService.isConnected()) {
      try {
        const dbNotices = await mongoService.getNotices();
        if (Array.isArray(dbNotices) && dbNotices.length > 0) {
          const cleanNotices = this.deduplicateById(dbNotices);
          this.saveNoticesToDisk(cleanNotices, false);
          return cleanNotices;
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice querying notices from MongoDB:', err);
      }
    }
    try {
      if (fs.existsSync(NOTICES_FILE)) {
        const raw = fs.readFileSync(NOTICES_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return this.deduplicateById(parsed);
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading notices.json:', err);
    }
    this.saveNoticesToDisk(initialNotices);
    return [...initialNotices];
  }

  public saveNoticesToDisk(noticesList: Notice[], syncToMongo = true): void {
    try {
      this.ensureDirectories();
      const cleanNotices = this.deduplicateById(noticesList);
      fs.writeFileSync(NOTICES_FILE, JSON.stringify(cleanNotices, null, 2), 'utf-8');
      if (syncToMongo && mongoService.isConnected()) {
        mongoService.saveAllNotices(cleanNotices).catch(() => {});
      }
    } catch (err) {
      console.error('[PersistentStorage] Error writing notices.json:', err);
    }
  }

  // --- Homework Persistence ---
  public async loadHomework(): Promise<Homework[]> {
    this.ensureDirectories();
    if (mongoService.isConnected()) {
      try {
        const dbHomework = await mongoService.getHomework();
        if (Array.isArray(dbHomework) && dbHomework.length > 0) {
          this.saveHomeworkToDisk(dbHomework, false);
          return dbHomework;
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice querying homework from MongoDB:', err);
      }
    }
    try {
      if (fs.existsSync(HOMEWORK_FILE)) {
        const raw = fs.readFileSync(HOMEWORK_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading homework.json:', err);
    }
    this.saveHomeworkToDisk(initialHomework);
    return [...initialHomework];
  }

  public saveHomeworkToDisk(hwList: Homework[], syncToMongo = true): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(HOMEWORK_FILE, JSON.stringify(hwList, null, 2), 'utf-8');
      if (syncToMongo && mongoService.isConnected()) {
        mongoService.saveAllHomework(hwList).catch(() => {});
      }
    } catch (err) {
      console.error('[PersistentStorage] Error writing homework.json:', err);
    }
  }

  // --- Hostels & Rooms Persistence ---
  public async loadHostels(): Promise<Hostel[]> {
    this.ensureDirectories();
    if (mongoService.isConnected()) {
      try {
        const dbHostels = await mongoService.getHostels();
        if (Array.isArray(dbHostels) && dbHostels.length > 0) {
          this.saveHostelsToDisk(dbHostels, false);
          return dbHostels;
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice querying hostels from MongoDB:', err);
      }
    }
    try {
      if (fs.existsSync(HOSTELS_FILE)) {
        const raw = fs.readFileSync(HOSTELS_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading hostels.json:', err);
    }
    this.saveHostelsToDisk(initialHostels);
    return [...initialHostels];
  }

  public saveHostelsToDisk(list: Hostel[], syncToMongo = true): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(HOSTELS_FILE, JSON.stringify(list, null, 2), 'utf-8');
      if (syncToMongo && mongoService.isConnected()) {
        mongoService.saveAllHostels(list).catch(() => {});
      }
    } catch (err) {
      console.error('[PersistentStorage] Error writing hostels.json:', err);
    }
  }

  public async loadHostelRooms(): Promise<HostelRoom[]> {
    this.ensureDirectories();
    if (mongoService.isConnected()) {
      try {
        const dbRooms = await mongoService.getHostelRooms();
        if (Array.isArray(dbRooms) && dbRooms.length > 0) {
          this.saveHostelRoomsToDisk(dbRooms, false);
          return dbRooms;
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice querying hostel rooms from MongoDB:', err);
      }
    }
    try {
      if (fs.existsSync(HOSTEL_ROOMS_FILE)) {
        const raw = fs.readFileSync(HOSTEL_ROOMS_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading hostelRooms.json:', err);
    }
    this.saveHostelRoomsToDisk(initialHostelRooms);
    return [...initialHostelRooms];
  }

  public saveHostelRoomsToDisk(list: HostelRoom[], syncToMongo = true): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(HOSTEL_ROOMS_FILE, JSON.stringify(list, null, 2), 'utf-8');
      if (syncToMongo && mongoService.isConnected()) {
        mongoService.saveAllHostelRooms(list).catch(() => {});
      }
    } catch (err) {
      console.error('[PersistentStorage] Error writing hostelRooms.json:', err);
    }
  }

  // --- Transport (Vehicles & Routes) Persistence ---
  public async loadVehicles(): Promise<TransportVehicle[]> {
    this.ensureDirectories();
    if (mongoService.isConnected()) {
      try {
        const dbVehicles = await mongoService.getVehicles();
        if (Array.isArray(dbVehicles) && dbVehicles.length > 0) {
          this.saveVehiclesToDisk(dbVehicles, false);
          return dbVehicles;
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice querying vehicles from MongoDB:', err);
      }
    }
    try {
      if (fs.existsSync(VEHICLES_FILE)) {
        const raw = fs.readFileSync(VEHICLES_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading vehicles.json:', err);
    }
    this.saveVehiclesToDisk(initialVehicles);
    return [...initialVehicles];
  }

  public saveVehiclesToDisk(list: TransportVehicle[], syncToMongo = true): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(VEHICLES_FILE, JSON.stringify(list, null, 2), 'utf-8');
      if (syncToMongo && mongoService.isConnected()) {
        mongoService.saveAllVehicles(list).catch(() => {});
      }
    } catch (err) {
      console.error('[PersistentStorage] Error writing vehicles.json:', err);
    }
  }

  public async loadRoutes(): Promise<TransportRoute[]> {
    this.ensureDirectories();
    if (mongoService.isConnected()) {
      try {
        const dbRoutes = await mongoService.getRoutes();
        if (Array.isArray(dbRoutes) && dbRoutes.length > 0) {
          this.saveRoutesToDisk(dbRoutes, false);
          return dbRoutes;
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice querying routes from MongoDB:', err);
      }
    }
    try {
      if (fs.existsSync(ROUTES_FILE)) {
        const raw = fs.readFileSync(ROUTES_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading routes.json:', err);
    }
    this.saveRoutesToDisk(initialRoutes);
    return [...initialRoutes];
  }

  public saveRoutesToDisk(list: TransportRoute[], syncToMongo = true): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(ROUTES_FILE, JSON.stringify(list, null, 2), 'utf-8');
      if (syncToMongo && mongoService.isConnected()) {
        mongoService.saveAllRoutes(list).catch(() => {});
      }
    } catch (err) {
      console.error('[PersistentStorage] Error writing routes.json:', err);
    }
  }

  // --- Audit Logs Persistence ---
  public async loadAuditLogs(): Promise<AuditLog[]> {
    this.ensureDirectories();
    if (mongoService.isConnected()) {
      try {
        const dbLogs = await mongoService.getAuditLogs();
        if (Array.isArray(dbLogs) && dbLogs.length > 0) {
          this.saveAuditLogsToDisk(dbLogs, false);
          return dbLogs;
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice querying audit logs from MongoDB:', err);
      }
    }
    try {
      if (fs.existsSync(AUDIT_LOGS_FILE)) {
        const raw = fs.readFileSync(AUDIT_LOGS_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading auditLogs.json:', err);
    }
    this.saveAuditLogsToDisk(initialAuditLogs || []);
    return [...(initialAuditLogs || [])];
  }

  public saveAuditLogsToDisk(logs: AuditLog[], syncToMongo = true): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(AUDIT_LOGS_FILE, JSON.stringify(logs, null, 2), 'utf-8');
      if (syncToMongo && mongoService.isConnected()) {
        mongoService.saveAllAuditLogs(logs).catch(() => {});
      }
    } catch (err) {
      console.error('[PersistentStorage] Error writing auditLogs.json:', err);
    }
  }

  // --- Admin Accounts Persistence ---
  public async loadAdminAccounts(): Promise<any[]> {
    this.ensureDirectories();
    try {
      if (fs.existsSync(ADMIN_ACCOUNTS_FILE)) {
        const raw = fs.readFileSync(ADMIN_ACCOUNTS_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading adminAccounts.json:', err);
    }
    this.saveAdminAccountsToDisk(initialAdminAccounts || []);
    return [...(initialAdminAccounts || [])];
  }

  public saveAdminAccountsToDisk(admins: any[]): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(ADMIN_ACCOUNTS_FILE, JSON.stringify(admins, null, 2), 'utf-8');
    } catch (err) {
      console.error('[PersistentStorage] Error writing adminAccounts.json:', err);
    }
  }

  // --- Parent Accounts Persistence ---
  public async loadParentAccounts(): Promise<any[]> {
    this.ensureDirectories();
    try {
      if (fs.existsSync(PARENT_ACCOUNTS_FILE)) {
        const raw = fs.readFileSync(PARENT_ACCOUNTS_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading parentAccounts.json:', err);
    }
    return [];
  }

  public saveParentAccountsToDisk(parents: any[]): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(PARENT_ACCOUNTS_FILE, JSON.stringify(parents, null, 2), 'utf-8');
    } catch (err) {
      console.error('[PersistentStorage] Error writing parentAccounts.json:', err);
    }
  }

  // --- Facilities Persistence ---
  public async loadFacilities(): Promise<any[]> {
    this.ensureDirectories();
    if (mongoService.isConnected()) {
      try {
        const mongoFacilities = await mongoService.getFacilities();
        if (Array.isArray(mongoFacilities) && mongoFacilities.length > 0) {
          console.log(`[PersistentStorage] Loaded ${mongoFacilities.length} facilities from MongoDB.`);
          this.saveFacilitiesToDisk(mongoFacilities);
          return mongoFacilities;
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice loading facilities from MongoDB:', err);
      }
    }
    try {
      if (fs.existsSync(FACILITIES_FILE)) {
        const raw = fs.readFileSync(FACILITIES_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          if (mongoService.isConnected()) {
            mongoService.saveAllFacilities(parsed).catch(() => {});
          }
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading facilities.json:', err);
    }
    return [];
  }

  public saveFacilitiesToDisk(facilities: any[]): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(FACILITIES_FILE, JSON.stringify(facilities, null, 2), 'utf-8');
      if (mongoService.isConnected()) {
        mongoService.saveAllFacilities(facilities).catch((err) => {
          console.warn('[PersistentStorage] Notice saving facilities to MongoDB:', err);
        });
      }
    } catch (err) {
      console.error('[PersistentStorage] Error writing facilities.json:', err);
    }
  }

  // --- Gallery Persistence ---
  public async loadGallery(): Promise<any[]> {
    this.ensureDirectories();
    if (mongoService.isConnected()) {
      try {
        const mongoGallery = await mongoService.getGallery();
        if (Array.isArray(mongoGallery) && mongoGallery.length > 0) {
          console.log(`[PersistentStorage] Loaded ${mongoGallery.length} gallery items from MongoDB.`);
          this.saveGalleryToDisk(mongoGallery);
          return mongoGallery;
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice loading gallery from MongoDB:', err);
      }
    }
    try {
      if (fs.existsSync(GALLERY_FILE)) {
        const raw = fs.readFileSync(GALLERY_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          if (mongoService.isConnected()) {
            mongoService.saveAllGallery(parsed).catch(() => {});
          }
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading gallery.json:', err);
    }
    return [];
  }

  public saveGalleryToDisk(gallery: any[]): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(GALLERY_FILE, JSON.stringify(gallery, null, 2), 'utf-8');
      if (mongoService.isConnected()) {
        mongoService.saveAllGallery(gallery).catch((err) => {
          console.warn('[PersistentStorage] Notice saving gallery to MongoDB:', err);
        });
      }
    } catch (err) {
      console.error('[PersistentStorage] Error writing gallery.json:', err);
    }
  }

  // --- Admission Enquiries Persistence ---
  public async loadAdmissionEnquiries(): Promise<any[]> {
    this.ensureDirectories();
    if (mongoService.isConnected()) {
      try {
        const mongoEnquiries = await mongoService.getAdmissionEnquiries();
        if (Array.isArray(mongoEnquiries) && mongoEnquiries.length > 0) {
          console.log(`[PersistentStorage] Loaded ${mongoEnquiries.length} admission enquiries from MongoDB.`);
          this.saveAdmissionEnquiriesToDisk(mongoEnquiries);
          return mongoEnquiries;
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice loading admission enquiries from MongoDB:', err);
      }
    }
    try {
      if (fs.existsSync(ADMISSION_ENQUIRIES_FILE)) {
        const raw = fs.readFileSync(ADMISSION_ENQUIRIES_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          if (mongoService.isConnected()) {
            mongoService.saveAllAdmissionEnquiries(parsed).catch(() => {});
          }
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading admissionEnquiries.json:', err);
    }
    return [];
  }

  public saveAdmissionEnquiriesToDisk(enquiries: any[]): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(ADMISSION_ENQUIRIES_FILE, JSON.stringify(enquiries, null, 2), 'utf-8');
      if (mongoService.isConnected()) {
        mongoService.saveAllAdmissionEnquiries(enquiries).catch((err) => {
          console.warn('[PersistentStorage] Notice saving admission enquiries to MongoDB:', err);
        });
      }
    } catch (err) {
      console.error('[PersistentStorage] Error writing admissionEnquiries.json:', err);
    }
  }

  public async loadHeroSlides(): Promise<any[]> {
    if (mongoService.isConnected()) {
      try {
        const mongoSlides = await mongoService.getHeroSlides();
        if (Array.isArray(mongoSlides) && mongoSlides.length > 0) {
          console.log(`[PersistentStorage] Loaded ${mongoSlides.length} hero slides from MongoDB.`);
          this.saveHeroSlidesToDisk(mongoSlides);
          return mongoSlides;
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice loading hero slides from MongoDB:', err);
      }
    }
    try {
      if (fs.existsSync(HERO_SLIDES_FILE)) {
        const raw = fs.readFileSync(HERO_SLIDES_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          if (mongoService.isConnected()) {
            mongoService.saveAllHeroSlides(parsed).catch(() => {});
          }
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading heroSlides.json:', err);
    }
    return [];
  }

  public saveHeroSlidesToDisk(slides: any[]): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(HERO_SLIDES_FILE, JSON.stringify(slides, null, 2), 'utf-8');
      if (mongoService.isConnected()) {
        mongoService.saveAllHeroSlides(slides).catch((err) => {
          console.warn('[PersistentStorage] Notice saving hero slides to MongoDB:', err);
        });
      }
    } catch (err) {
      console.error('[PersistentStorage] Error writing heroSlides.json:', err);
    }
  }

  public async loadLeadership(): Promise<any[]> {
    if (mongoService.isConnected()) {
      try {
        const mongoLeadership = await mongoService.getLeadership();
        if (Array.isArray(mongoLeadership) && mongoLeadership.length > 0) {
          console.log(`[PersistentStorage] Loaded ${mongoLeadership.length} leadership profiles from MongoDB.`);
          this.saveLeadershipToDisk(mongoLeadership);
          return mongoLeadership;
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice loading leadership from MongoDB:', err);
      }
    }
    try {
      if (fs.existsSync(LEADERSHIP_FILE)) {
        const raw = fs.readFileSync(LEADERSHIP_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          if (mongoService.isConnected()) {
            mongoService.saveAllLeadership(parsed).catch(() => {});
          }
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading leadership.json:', err);
    }
    return [];
  }

  public saveLeadershipToDisk(leadership: any[]): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(LEADERSHIP_FILE, JSON.stringify(leadership, null, 2), 'utf-8');
      if (mongoService.isConnected()) {
        mongoService.saveAllLeadership(leadership).catch((err) => {
          console.warn('[PersistentStorage] Notice saving leadership to MongoDB:', err);
        });
      }
    } catch (err) {
      console.error('[PersistentStorage] Error writing leadership.json:', err);
    }
  }

  public async loadEvents(): Promise<any[]> {
    if (mongoService.isConnected()) {
      try {
        const mongoEvents = await mongoService.getWebsiteEvents();
        if (Array.isArray(mongoEvents) && mongoEvents.length > 0) {
          console.log(`[PersistentStorage] Loaded ${mongoEvents.length} website events from MongoDB.`);
          this.saveEventsToDisk(mongoEvents);
          return mongoEvents;
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice loading website events from MongoDB:', err);
      }
    }
    try {
      if (fs.existsSync(EVENTS_FILE)) {
        const raw = fs.readFileSync(EVENTS_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) {
          if (mongoService.isConnected()) {
            mongoService.saveAllWebsiteEvents(parsed).catch(() => {});
          }
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading events.json:', err);
    }
    return [];
  }

  public saveEventsToDisk(events: any[]): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(EVENTS_FILE, JSON.stringify(events, null, 2), 'utf-8');
      if (mongoService.isConnected()) {
        mongoService.saveAllWebsiteEvents(events).catch((err) => {
          console.warn('[PersistentStorage] Notice saving website events to MongoDB:', err);
        });
      }
    } catch (err) {
      console.error('[PersistentStorage] Error writing events.json:', err);
    }
  }

  public async loadWebsiteContent(): Promise<any> {
    if (mongoService.isConnected()) {
      try {
        const mongoContent = await mongoService.getWebsiteContent();
        if (mongoContent && typeof mongoContent === 'object') {
          console.log(`[PersistentStorage] Loaded website content from MongoDB.`);
          this.saveWebsiteContentToDisk(mongoContent);
          return mongoContent;
        }
      } catch (err) {
        console.warn('[PersistentStorage] Notice loading website content from MongoDB:', err);
      }
    }
    try {
      if (fs.existsSync(WEBSITE_CONTENT_FILE)) {
        const raw = fs.readFileSync(WEBSITE_CONTENT_FILE, 'utf-8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          if (mongoService.isConnected()) {
            mongoService.saveWebsiteContent(parsed).catch(() => {});
          }
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading websiteContent.json:', err);
    }
    return null;
  }

  public saveWebsiteContentToDisk(content: any): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(WEBSITE_CONTENT_FILE, JSON.stringify(content, null, 2), 'utf-8');
      if (mongoService.isConnected() && content) {
        mongoService.saveWebsiteContent(content).catch((err) => {
          console.warn('[PersistentStorage] Notice saving website content to MongoDB:', err);
        });
      }
    } catch (err) {
      console.error('[PersistentStorage] Error writing websiteContent.json:', err);
    }
  }
}

export const persistentStorage = new PersistentStorageManager();
