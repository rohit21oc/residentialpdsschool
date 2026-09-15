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

// Default School Logo Emblem SVG Buffer (High-resolution vector crest for Residential PDS Public School)
const DEFAULT_LOGO_SVG = `<?xml version="1.0" encoding="UTF-8"?>
<svg width="400" height="400" viewBox="44 18 312 364" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="shieldGrad" x1="50" y1="20" x2="350" y2="380" gradientUnits="userSpaceOnUse">
      <stop stop-color="#0f172a"/>
      <stop offset="0.5" stop-color="#1e3a8a"/>
      <stop offset="1" stop-color="#172554"/>
    </linearGradient>
    <linearGradient id="goldGrad" x1="0" y1="0" x2="1" y2="1">
      <stop stop-color="#fef08a"/>
      <stop offset="0.5" stop-color="#f59e0b"/>
      <stop offset="1" stop-color="#b45309"/>
    </linearGradient>
  </defs>
  <!-- Outer Shield -->
  <path d="M200 24C280 24 350 48 350 110C350 260 200 376 200 376C200 376 50 260 50 110C50 48 120 24 200 24Z" fill="url(#shieldGrad)" stroke="url(#goldGrad)" stroke-width="8" stroke-linejoin="round"/>
  <!-- Inner Rim -->
  <path d="M200 44C268 44 330 65 330 118C330 245 200 350 200 350C200 350 70 245 70 118C70 65 132 44 200 44Z" stroke="url(#goldGrad)" stroke-width="2" stroke-dasharray="6 4"/>
  <!-- Open Book of Knowledge -->
  <path d="M140 230C165 215 190 220 200 225C210 220 235 215 260 230V150C235 135 210 140 200 145C190 140 165 135 140 150V230Z" fill="white" opacity="0.95"/>
  <path d="M200 145V225" stroke="#1e3a8a" stroke-width="3"/>
  <line x1="152" y1="168" x2="188" y2="162" stroke="#1e3a8a" stroke-width="2"/>
  <line x1="152" y1="184" x2="188" y2="178" stroke="#1e3a8a" stroke-width="2"/>
  <line x1="152" y1="200" x2="188" y2="194" stroke="#1e3a8a" stroke-width="2"/>
  <line x1="212" y1="162" x2="248" y2="168" stroke="#1e3a8a" stroke-width="2"/>
  <line x1="212" y1="178" x2="248" y2="184" stroke="#1e3a8a" stroke-width="2"/>
  <line x1="212" y1="194" x2="248" y2="200" stroke="#1e3a8a" stroke-width="2"/>
  <!-- Flaming Torch of Wisdom -->
  <path d="M200 85C208 98 214 108 210 120C206 128 200 134 200 134C200 134 194 128 190 120C186 108 192 98 200 85Z" fill="url(#goldGrad)"/>
  <!-- Laurel Wreath Leaves (Left) -->
  <circle cx="110" cy="180" r="10" fill="url(#goldGrad)" opacity="0.85"/>
  <circle cx="100" cy="210" r="10" fill="url(#goldGrad)" opacity="0.85"/>
  <circle cx="106" cy="240" r="10" fill="url(#goldGrad)" opacity="0.85"/>
  <circle cx="125" cy="270" r="10" fill="url(#goldGrad)" opacity="0.85"/>
  <circle cx="150" cy="295" r="10" fill="url(#goldGrad)" opacity="0.85"/>
  <!-- Laurel Wreath Leaves (Right) -->
  <circle cx="290" cy="180" r="10" fill="url(#goldGrad)" opacity="0.85"/>
  <circle cx="300" cy="210" r="10" fill="url(#goldGrad)" opacity="0.85"/>
  <circle cx="294" cy="240" r="10" fill="url(#goldGrad)" opacity="0.85"/>
  <circle cx="275" cy="270" r="10" fill="url(#goldGrad)" opacity="0.85"/>
  <circle cx="250" cy="295" r="10" fill="url(#goldGrad)" opacity="0.85"/>
  <!-- Banner Ribbon Bottom -->
  <path d="M100 320L200 305L300 320L285 345L200 332L115 345L100 320Z" fill="url(#goldGrad)"/>
  <text x="200" y="328" text-anchor="middle" font-family="sans-serif" font-size="11.5" font-weight="900" fill="#0f172a" letter-spacing="2">SHEOHAR • ESTD 2012</text>
  <!-- Top School Title Arc -->
  <text x="200" y="72" text-anchor="middle" font-family="sans-serif" font-size="12.5" font-weight="800" fill="url(#goldGrad)" letter-spacing="2">RESIDENTIAL PDS PUBLIC SCHOOL</text>
</svg>`;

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

    // 1. Seed Default School Emblem
    const defaultLogoKey = 'school/school-logo/6d803721-266e-4895-907b-562d8586e5fd.png';
    const logoBuffer = Buffer.from(DEFAULT_LOGO_SVG, 'utf-8');
    const logoContentType = 'image/svg+xml';
    await this.saveFile(defaultLogoKey, logoBuffer, logoContentType);

    // Also register default logo metadata
    const logoMeta: R2FileMetadata = {
      fileKey: defaultLogoKey,
      originalFileName: 'school-emblem.svg',
      contentType: logoContentType,
      fileSize: logoBuffer.length,
      storageProvider: 'CLOUDFLARE_R2',
      uploadedAt: '2026-01-01T00:00:00.000Z',
      folder: 'school-logo',
      isTemporary: false,
      associatedEntity: { type: 'SCHOOL_LOGO', id: 'settings' },
    };
    await this.saveFileMetadata(logoMeta);

    // 2. Load File Metadata into memory cache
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
      r2StorageService.uploadObjectBuffer(fileKey, buffer, contentType).catch((e) => {
        console.warn(`[PersistentStorage] Async R2 live upload note for ${fileKey}:`, e?.message);
      });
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

    // 5. Fallback for school emblem / logo
    if (fileKey.includes('school-logo') || fileKey.includes('6d803721')) {
      const logoBuffer = Buffer.from(DEFAULT_LOGO_SVG, 'utf-8');
      const logoContentType = 'image/svg+xml';
      this.inMemoryCache.set(fileKey, { data: logoBuffer, contentType: logoContentType });
      return { data: logoBuffer, contentType: logoContentType };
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
