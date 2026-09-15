import fs from 'fs';
import path from 'path';
import { R2FileMetadata, SchoolSettings, Student, StudyMaterial } from '../../src/types/index.ts';
import { initialSchoolSettings, initialStudents, initialStudyMaterials } from '../../src/data/mockDatabase.ts';
import { mongoService } from '../db/mongo.ts';
import { r2StorageService } from './R2StorageService.ts';

const DATA_DIR = path.join(process.cwd(), 'data');
const STORAGE_DIR = path.join(DATA_DIR, 'storage');
const STUDENTS_FILE = path.join(DATA_DIR, 'students.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'schoolSettings.json');
const METADATA_FILE = path.join(DATA_DIR, 'fileMetadata.json');
const STUDY_MATERIALS_FILE = path.join(DATA_DIR, 'studyMaterials.json');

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

    // Load File Metadata into memory cache
    await this.loadFileMetadata();

    this.initialized = true;
    console.log(`[PersistentStorage] Initialized with ${this.fileMetadataMap.size} files tracked in metadata.`);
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
        if (Array.isArray(mongoStudents) && mongoStudents.length > 0) {
          console.log(`[PersistentStorage] Loaded ${mongoStudents.length} students from MongoDB.`);
          this.saveStudentsToDisk(mongoStudents);
          return mongoStudents;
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
        if (Array.isArray(parsed) && parsed.length > 0) {
          console.log(`[PersistentStorage] Loaded ${parsed.length} students from local disk.`);
          return parsed;
        }
      }
    } catch (err) {
      console.warn('[PersistentStorage] Notice reading students.json:', err);
    }

    // 3. Fallback to initial students & seed disk
    console.log(`[PersistentStorage] Initializing ${initialStudents.length} students from seed data.`);
    this.saveStudentsToDisk(initialStudents);
    if (mongoService.isConnected()) {
      for (const st of initialStudents) {
        mongoService.insertStudent(st).catch(() => {});
      }
    }
    return [...initialStudents];
  }

  public saveStudentsToDisk(students: Student[]): void {
    try {
      this.ensureDirectories();
      fs.writeFileSync(STUDENTS_FILE, JSON.stringify(students, null, 2), 'utf-8');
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
    } catch (err) {
      console.error('[PersistentStorage] Error writing studyMaterials.json:', err);
    }
  }
}

export const persistentStorage = new PersistentStorageManager();
