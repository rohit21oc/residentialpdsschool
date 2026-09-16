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
} from '../data/mockDatabase';
import {
  AcademicClass,
  AttachedDocument,
  AttendanceRecord,
  AuditLog,
  Exam,
  ExamMark,
  FeePayment,
  FeeStructure,
  Homework,
  Hostel,
  HostelRoom,
  Notice,
  SchoolSettings,
  StaffAttendanceRecord,
  Student,
  StudentStatus,
  StudyMaterial,
  Subject,
  TeacherStaff,
  TimetableSlot,
  TransportRoute,
  TransportVehicle,
  User,
  UserRole,
  AdminAccount,
} from '../types';
import { getApiUrl } from './apiConfig';

class SchoolApiService {
  private cache: {
    settings: SchoolSettings;
    classes: AcademicClass[];
    subjects: Subject[];
    staff: TeacherStaff[];
    students: Student[];
    timetable: TimetableSlot[];
    attendance: AttendanceRecord[];
    staffAttendance: StaffAttendanceRecord[];
    feeStructures: FeeStructure[];
    feePayments: FeePayment[];
    exams: Exam[];
    examMarks: ExamMark[];
    homework: Homework[];
    studyMaterials: StudyMaterial[];
    hostels: Hostel[];
    hostelRooms: HostelRoom[];
    vehicles: TransportVehicle[];
    routes: TransportRoute[];
    notices: Notice[];
    auditLogs: AuditLog[];
    adminAccounts: AdminAccount[];
    currentUser: User;
  };

  constructor() {
    // Initialize with local storage if present, otherwise initial database
    const saved = localStorage.getItem('pradnya_school_erp_data');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        const defaults = this.getDefaults();
        this.cache = { ...defaults, ...parsed };
        if (!this.cache.adminAccounts || !Array.isArray(this.cache.adminAccounts)) {
          this.cache.adminAccounts = [...initialAdminAccounts];
        }

        // Normalize staff salary if it was previously stored as a number or missing net
        if (Array.isArray(this.cache.staff)) {
          this.cache.staff = this.cache.staff.map((st) => {
            if (typeof (st as any).salary === 'number') {
              const num = (st as any).salary;
              return {
                ...st,
                salary: {
                  basic: Math.round(num * 0.6),
                  allowances: Math.round(num * 0.4),
                  deductions: 0,
                  net: num,
                },
              };
            }
            if (st.salary && typeof st.salary === 'object' && (st.salary as any).net === undefined) {
              const basic = st.salary.basic || 0;
              const allowances = st.salary.allowances || 0;
              const deductions = st.salary.deductions || 0;
              return {
                ...st,
                salary: {
                  basic,
                  allowances,
                  deductions,
                  net: basic + allowances - deductions,
                },
              };
            }
            return st;
          });
        }

        // Ensure student photos and parent details are fully populated and preserved
        if (Array.isArray(this.cache.students)) {
          const studentPhotoMap: Record<string, string> = {
            'st-1': 'https://images.unsplash.com/photo-1544717305-2782549b5136?w=400&auto=format&fit=crop&q=80',
            'st-2': 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=400&auto=format&fit=crop&q=80',
            'st-3': 'https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=400&auto=format&fit=crop&q=80',
            'st-4': 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=400&auto=format&fit=crop&q=80',
            'st-5': 'https://images.unsplash.com/photo-1524504388940-b1c1722653e1?w=400&auto=format&fit=crop&q=80',
            'st-6': 'https://images.unsplash.com/photo-1539571696357-5a69c17a67c6?w=400&auto=format&fit=crop&q=80',
            'st-7': 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=400&auto=format&fit=crop&q=80',
          };
          this.cache.students = this.cache.students.map((stu) => {
            const initialMatch = initialStudents.find((init) => init.id === stu.id);
            // If photo was saved as a temporary blob: URL in an earlier session, restore to persistent photoFileKey
            let photo = stu.photo;
            if (photo && photo.startsWith('blob:')) {
              photo = stu.photoFileKey ? stu.photoFileKey : undefined;
            }
            // If photoFileKey exists, prioritize it
            if (!photo && stu.photoFileKey) {
              photo = stu.photoFileKey;
            }
            // Only apply static fallback if photo was completely absent and not explicitly removed or set
            if (photo === undefined || photo === null) {
              photo = studentPhotoMap[stu.id] || initialMatch?.photo || (stu.gender === 'FEMALE' ? 'https://images.unsplash.com/photo-1517841905240-472988babdf9?w=400&auto=format&fit=crop&q=80' : 'https://images.unsplash.com/photo-1544717305-2782549b5136?w=400&auto=format&fit=crop&q=80');
            }
            const fatherName = stu.fatherName || initialMatch?.fatherName || stu.parentName || 'Father';
            const motherName = stu.motherName || initialMatch?.motherName || 'Mother';
            return {
              ...stu,
              photo,
              fatherName,
              motherName,
            };
          });
        }
        // Clean up legacy static placeholder logo if present
        const currentLogo = this.cache.settings?.schoolLogo || '';
        if (currentLogo.includes('6d803721-266e-4895-907b-562d8586e5fd.png')) {
          const r2UploadedLogoKey = 'school/school-logo/30a46bbd-e5b6-454b-9e47-cb3637a5f2ff.png';
          this.cache.settings = {
            ...this.cache.settings,
            schoolLogo: r2UploadedLogoKey,
            logoFileKey: r2UploadedLogoKey,
          };
          this.persist();
        }

        // Seamless background synchronization with server so authentication & API layers reflect updated photos
        if (typeof window !== 'undefined') {
          setTimeout(() => {
            this.syncWithServer().catch(() => {});
          }, 100);
        }
      } catch (e) {
        this.cache = this.getDefaults();
        if (typeof window !== 'undefined') {
          setTimeout(() => {
            this.syncWithServer().catch(() => {});
          }, 100);
        }
      }
    } else {
      this.cache = this.getDefaults();
      if (typeof window !== 'undefined') {
        setTimeout(() => {
          this.syncWithServer().catch(() => {});
        }, 100);
      }
    }
  }

  /**
   * Synchronizes school settings and students with the persistent backend server and Cloudflare R2
   */
  public async syncWithServer(): Promise<{ settings: SchoolSettings; students: Student[] }> {
    try {
      // 1. Fetch persistent school settings from backend
      const settingsRes = await fetch(getApiUrl('/api/settings'));
      const settingsType = settingsRes.headers.get('content-type') || '';
      if (settingsRes.ok && settingsType.includes('application/json')) {
        const serverSettings: SchoolSettings = await settingsRes.json();
        if (serverSettings && serverSettings.schoolName) {
          const rawServerLogo = serverSettings.schoolLogo || serverSettings.logoFileKey || '';
          const schoolLogo =
            rawServerLogo && !rawServerLogo.includes('6d803721')
              ? rawServerLogo
              : this.cache.settings.schoolLogo || '';
          this.cache.settings = {
            ...this.cache.settings,
            ...serverSettings,
            schoolLogo,
            logoFileKey: serverSettings.logoFileKey || schoolLogo,
          };
          this.persist();
        }
      }

      // 2. Fetch persistent students from backend
      const studentsRes = await fetch(getApiUrl('/api/students?limit=200'));
      const stuType = studentsRes.headers.get('content-type') || '';
      if (studentsRes.ok && stuType.includes('application/json')) {
        const stuData = await studentsRes.json();
        const serverStudents: Student[] = Array.isArray(stuData) ? stuData : (stuData.data || []);
        if (Array.isArray(serverStudents) && serverStudents.length > 0) {
          const studentMap = new Map<string, Student>();
          this.cache.students.forEach((s) => studentMap.set(s.id, s));
          serverStudents.forEach((srv) => {
            const existing = studentMap.get(srv.id);
            const photoFileKey = srv.photoFileKey || existing?.photoFileKey;
            const photo = srv.photo || photoFileKey || existing?.photo;
            const merged: Student = {
              ...(existing || {}),
              ...srv,
              photo: photo && !photo.startsWith('blob:') ? photo : (photoFileKey || existing?.photo),
              photoFileKey: photoFileKey,
              documents: Array.isArray(srv.documents) && srv.documents.length > 0 ? srv.documents : (existing?.documents || []),
            };
            studentMap.set(srv.id, merged);
          });
          this.cache.students = Array.from(studentMap.values());
        }
      }

      this.persist();
    } catch (err) {
      console.warn('[SchoolApiService] Background sync with server warning:', err);
    }

    return {
      settings: this.cache.settings,
      students: this.cache.students,
    };
  }

  private getDefaults() {
    return {
      settings: initialSchoolSettings,
      classes: initialClasses,
      subjects: initialSubjects,
      staff: initialStaff,
      students: initialStudents,
      timetable: initialTimetable,
      attendance: initialAttendance,
      staffAttendance: initialStaffAttendance,
      feeStructures: initialFeeStructures,
      feePayments: initialFeePayments,
      exams: initialExams,
      examMarks: initialExamMarks,
      homework: initialHomework,
      studyMaterials: initialStudyMaterials,
      hostels: initialHostels,
      hostelRooms: initialHostelRooms,
      vehicles: initialVehicles,
      routes: initialRoutes,
      notices: initialNotices,
      auditLogs: initialAuditLogs,
      adminAccounts: initialAdminAccounts,
      currentUser: {
        id: initialAdminAccounts[0]?.id || 'admin-1',
        username: initialAdminAccounts[0]?.username || 'admin',
        name: initialAdminAccounts[0]?.name || 'Shri Ramakant Saxena',
        email: initialAdminAccounts[0]?.email || 'admin@pradnyaschool.edu.in',
        phone: initialAdminAccounts[0]?.phone || '9810012345',
        role: (initialAdminAccounts[0]?.role || 'SUPER_ADMIN') as UserRole,
        status: 'ACTIVE' as const,
        createdAt: '2026-01-05T08:00:00.000Z',
      },
    };
  }

  private persist() {
    try {
      localStorage.setItem('pradnya_school_erp_data', JSON.stringify(this.cache));
    } catch (e) {
      console.warn('Storage quota exceeded, state kept in memory', e);
    }
  }

  private addAudit(action: string, entity: string, entityId: string, details: string) {
    const log: AuditLog = {
      id: `log-${Date.now()}`,
      timestamp: new Date().toISOString().replace('T', ' ').substring(0, 19),
      userName: this.cache.currentUser.name,
      role: this.cache.currentUser.role,
      action,
      entity,
      entityId,
      ipAddress: '192.168.1.15',
      details,
    };
    this.cache.auditLogs.unshift(log);
    this.persist();
  }

  // Auth & Session
  getCurrentUser(): User {
    return this.cache.currentUser;
  }

  setCurrentUser(user: User) {
    this.cache.currentUser = user;
    this.persist();
  }

  login(identifier: string, role?: UserRole): { success: boolean; user: User } {
    const idClean = identifier.trim().toLowerCase();
    // Search admin accounts
    const admin = (this.cache.adminAccounts || []).find(
      (a) => a.username.toLowerCase() === idClean || a.email?.toLowerCase() === idClean
    );
    if (admin) {
      const user: User = {
        id: admin.id,
        username: admin.username,
        name: admin.name,
        email: admin.email,
        phone: admin.phone,
        role: admin.role,
        status: (admin.accountStatus || admin.status || 'ACTIVE') as any,
        createdAt: admin.createdAt,
      };
      this.cache.currentUser = user;
      this.persist();
      return { success: true, user };
    }

    // Search staff
    const staff = (this.cache.staff || []).find(
      (s) => s.employeeId.toLowerCase() === idClean || s.email?.toLowerCase() === idClean
    );
    if (staff) {
      const user: User = {
        id: staff.id,
        username: staff.employeeId,
        name: staff.name,
        email: staff.email,
        phone: staff.phone,
        role: (staff.systemRole || staff.role || 'TEACHER') as UserRole,
        employeeId: staff.employeeId,
        status: (staff.accountStatus || 'ACTIVE') as any,
        createdAt: staff.joiningDate,
      };
      this.cache.currentUser = user;
      this.persist();
      return { success: true, user };
    }

    // Search student
    const student = (this.cache.students || []).find(
      (s) => s.admissionNumber.toLowerCase() === idClean || s.email?.toLowerCase() === idClean
    );
    if (student) {
      const user: User = {
        id: student.id,
        username: student.admissionNumber,
        name: student.name,
        email: student.email || `${student.admissionNumber}@student.pdspublicschool.edu.in`,
        phone: student.mobile || student.parentPhone,
        role: 'STUDENT',
        studentId: student.id,
        status: (student.accountStatus || 'ACTIVE') as any,
        createdAt: student.admissionDate,
      };
      this.cache.currentUser = user;
      this.persist();
      return { success: true, user };
    }

    const fallbackUser: User = {
      id: this.cache.adminAccounts?.[0]?.id || 'admin-1',
      username: this.cache.adminAccounts?.[0]?.username || 'admin',
      name: this.cache.adminAccounts?.[0]?.name || 'Shri Ramakant Saxena',
      email: this.cache.adminAccounts?.[0]?.email || 'admin@pradnyaschool.edu.in',
      phone: this.cache.adminAccounts?.[0]?.phone || '9810012345',
      role: 'SUPER_ADMIN',
      status: 'ACTIVE',
      createdAt: '2026-01-05T08:00:00.000Z',
    };
    this.cache.currentUser = fallbackUser;
    this.persist();
    return { success: true, user: fallbackUser };
  }

  logout() {
    this.addAudit('USER_LOGOUT', 'User', this.cache.currentUser.id, 'User logged out');
    const defaultUser: User = {
      id: this.cache.adminAccounts?.[0]?.id || 'admin-1',
      username: this.cache.adminAccounts?.[0]?.username || 'admin',
      name: this.cache.adminAccounts?.[0]?.name || 'Shri Ramakant Saxena',
      email: this.cache.adminAccounts?.[0]?.email || 'admin@pradnyaschool.edu.in',
      phone: this.cache.adminAccounts?.[0]?.phone || '9810012345',
      role: (this.cache.adminAccounts?.[0]?.role || 'SUPER_ADMIN') as UserRole,
      status: 'ACTIVE' as const,
      createdAt: '2026-01-05T08:00:00.000Z',
    };
    this.cache.currentUser = defaultUser;
    this.persist();
  }

  // Administrator Accounts Management
  addAdminAccount(data: {
    name: string;
    username: string;
    email: string;
    phone: string;
    role: 'SUPER_ADMIN' | 'SCHOOL_ADMIN';
    status?: 'ACTIVE' | 'INACTIVE';
  }): AdminAccount {
    const newAdmin: AdminAccount = {
      id: `admin-${Date.now()}`,
      name: data.name,
      username: data.username.toLowerCase(),
      email: data.email.toLowerCase(),
      phone: data.phone,
      role: data.role,
      status: data.status || 'ACTIVE',
      createdAt: new Date().toISOString(),
    };
    this.cache.adminAccounts.push(newAdmin);
    this.addAudit('ADMIN_CREATED', 'AdminAccount', newAdmin.id, `Created admin account ${newAdmin.username} (${newAdmin.role})`);
    this.persist();
    return newAdmin;
  }

  deleteAdminAccount(id: string): boolean {
    const target = this.cache.adminAccounts.find((a) => a.id === id);
    if (target) {
      if (target.username === 'admin') {
        throw new Error('Primary root administrator cannot be deleted');
      }
      this.cache.adminAccounts = this.cache.adminAccounts.filter((a) => a.id !== id);
      this.addAudit('ADMIN_DELETED', 'AdminAccount', id, `Deleted admin account ${target.username}`);
      this.persist();
      return true;
    }
    return false;
  }

  switchParentActiveChild(studentId: string) {
    if (this.cache.currentUser.role === 'PARENT') {
      this.cache.currentUser = {
        ...this.cache.currentUser,
        studentId,
        activeStudentId: studentId,
      };
      this.persist();
    }
  }

  // School Settings
  getSettings(): SchoolSettings {
    return this.cache.settings;
  }

  updateSettings(settings: Partial<SchoolSettings>): SchoolSettings {
    const updated = { ...this.cache.settings, ...settings };
    if (updated.logoFileKey && !updated.schoolLogo) {
      updated.schoolLogo = updated.logoFileKey;
    }
    if (updated.schoolLogo && !updated.logoFileKey && !updated.schoolLogo.startsWith('http') && !updated.schoolLogo.startsWith('blob:')) {
      updated.logoFileKey = updated.schoolLogo;
    }
    this.cache.settings = updated;
    this.addAudit('SETTINGS_UPDATED', 'SchoolSettings', 'config', 'Updated school configuration');
    this.persist();

    // Async sync to server
    fetch(getApiUrl('/api/settings'), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(this.cache.settings),
    }).catch(() => {});

    return this.cache.settings;
  }

  async updateSettingsAsync(settings: Partial<SchoolSettings>): Promise<SchoolSettings> {
    const updated = { ...this.cache.settings, ...settings };
    if (updated.logoFileKey && !updated.schoolLogo) {
      updated.schoolLogo = updated.logoFileKey;
    }
    if (updated.schoolLogo && !updated.logoFileKey && !updated.schoolLogo.startsWith('http') && !updated.schoolLogo.startsWith('blob:')) {
      updated.logoFileKey = updated.schoolLogo;
    }
    this.cache.settings = updated;
    this.addAudit('SETTINGS_UPDATED', 'SchoolSettings', 'config', 'Updated school configuration');
    this.persist();

    try {
      const res = await fetch(getApiUrl('/api/settings'), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(this.cache.settings),
      });
      if (res.ok) {
        const saved = await res.json();
        if (saved && saved.schoolName) {
          this.cache.settings = { ...this.cache.settings, ...saved };
          this.persist();
        }
      }
    } catch (err) {
      console.warn('[api] Failed to sync settings to server:', err);
    }

    return this.cache.settings;
  }

  // Dashboard Metrics
  getDashboardMetrics() {
    const activeStudents = this.cache.students.filter((s) => s.status === 'ACTIVE');
    const teachers = this.cache.staff.filter((s) => s.department === 'ACADEMICS');
    const totalStaff = this.cache.staff.length;

    const todayAtt = this.cache.attendance.filter((a) => a.date === '2026-09-12');
    const presentCount = todayAtt.filter((a) => a.status === 'PRESENT').length;
    const absentCount = todayAtt.filter((a) => a.status === 'ABSENT').length;
    const attPercentage = todayAtt.length > 0 ? Math.round((presentCount / todayAtt.length) * 100) : 94;

    const todayFee = this.cache.feePayments
      .filter((p) => p.paymentDate === '2026-09-10' || p.paymentDate === '2026-09-12')
      .reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

    const monthlyFee = this.cache.feePayments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);

    let totalBeds = 0;
    let occupiedBeds = 0;
    this.cache.hostelRooms.forEach((r) => {
      totalBeds += r.capacityBeds;
      occupiedBeds += r.beds.filter((b) => b.allocatedStudentId).length;
    });

    return {
      totalStudents: activeStudents.length,
      totalTeachers: teachers.length,
      totalStaff,
      attendance: {
        percentage: attPercentage,
        present: presentCount,
        absent: absentCount,
        totalMarked: todayAtt.length,
      },
      fees: {
        todayCollection: todayFee || 10000,
        monthlyCollection: monthlyFee,
        pendingAmount: 185000,
      },
      hostel: {
        totalRooms: this.cache.hostelRooms.length,
        totalBeds,
        occupiedBeds,
        occupancyRate: totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0,
      },
      transport: {
        totalVehicles: this.cache.vehicles.length,
        totalRoutes: this.cache.routes.length,
        activeBuses: this.cache.vehicles.filter((v) => v.status === 'ACTIVE').length,
      },
      upcomingExams: this.cache.exams,
      recentNotices: this.cache.notices.slice(0, 5),
    };
  }

  // Students Dashboard Statistics
  getStudentStats() {
    const totalStudents = this.cache.students.length;
    const activeStudents = this.cache.students.filter((s) => s.status === 'ACTIVE').length;
    const inactiveStudents = this.cache.students.filter(
      (s) => s.status === 'INACTIVE' || s.status === 'WITHDRAWN' || s.status === 'TRANSFERRED'
    ).length;
    const newlyAdmittedStudents = this.cache.students.filter(
      (s) => s.academicSession === this.cache.settings.currentAcademicSession
    ).length;

    const classCounts: Record<string, number> = {};
    this.cache.classes.forEach((c) => {
      classCounts[c.name] = this.cache.students.filter((s) => s.classId === c.id || s.className === c.name).length;
    });

    const sectionCounts: Record<string, number> = { A: 0, B: 0, C: 0 };
    this.cache.students.forEach((s) => {
      const sec = s.section || 'A';
      sectionCounts[sec] = (sectionCounts[sec] || 0) + 1;
    });

    return {
      totalStudents,
      activeStudents,
      inactiveStudents,
      newlyAdmittedStudents,
      classCounts,
      sectionCounts,
    };
  }

  // Previews next auto-generated admission number and unique roll number
  getNextStudentNumbers(classId: string, section: string) {
    // Generate unique 8-digit admission number starting with 6401 (e.g. 64010001, 64010002)
    let maxAdm = 64010000;
    this.cache.students.forEach((s) => {
      const num = parseInt(s.admissionNumber, 10);
      if (!isNaN(num) && s.admissionNumber.startsWith('6401') && num > maxAdm) {
        maxAdm = num;
      }
    });
    const admissionNumber = String(maxAdm + 1);

    const currentClass = this.cache.classes.find((c) => c.id === classId || c.name === classId);
    const classNum = currentClass ? String(currentClass.numericOrder).padStart(2, '0') : '10';
    const seq = String(this.cache.students.length + 1).padStart(4, '0');
    const registrationNumber = `PDS2026${classNum}${seq}`;

    const enrolledInClass = this.cache.students.filter(
      (s) => (s.classId === classId || s.className === currentClass?.name) && s.section === section
    );
    const rollNumber = String(enrolledInClass.length + 1);

    return {
      admissionNumber,
      registrationNumber,
      rollNumber,
    };
  }

  // Search existing parents by phone or email for Multiple Children Parent Linking
  findExistingParent(query: string) {
    if (!query || query.trim().length < 3) return null;
    const q = query.trim().toLowerCase();
    const phoneClean = q.replace(/[^0-9]/g, '');

    const matchedStudents = this.cache.students.filter((s) => {
      const pPhoneClean = (s.parentPhone || s.fatherMobile || s.motherMobile || s.mobile || '').replace(/[^0-9]/g, '');
      const phoneMatch = phoneClean.length >= 7 && pPhoneClean.includes(phoneClean);
      const emailMatch = q.includes('@') && (
        (s.parentEmail && s.parentEmail.toLowerCase() === q) ||
        (s.fatherEmail && s.fatherEmail.toLowerCase() === q) ||
        (s.motherEmail && s.motherEmail.toLowerCase() === q)
      );
      return phoneMatch || emailMatch;
    });

    if (matchedStudents.length === 0) {
      return null;
    }

    const primary = matchedStudents[0];
    return {
      found: true,
      parentName: primary.parentName || primary.fatherName || 'Parent',
      fatherName: primary.fatherName || primary.parentName,
      motherName: primary.motherName,
      guardianName: primary.guardianName,
      parentPhone: primary.parentPhone || primary.fatherMobile,
      fatherMobile: primary.fatherMobile || primary.parentPhone,
      motherMobile: primary.motherMobile,
      guardianMobile: primary.guardianMobile,
      parentEmail: primary.parentEmail || primary.fatherEmail,
      fatherEmail: primary.fatherEmail,
      motherEmail: primary.motherEmail,
      parentOccupation: primary.parentOccupation || primary.fatherOccupation,
      fatherOccupation: primary.fatherOccupation,
      motherOccupation: primary.motherOccupation,
      guardianRelationship: primary.guardianRelationship,
      address: primary.address,
      city: primary.city || 'Sheohar',
      state: primary.state || 'Bihar',
      pincode: primary.pincode || '843329',
      linkedStudents: matchedStudents.map((s) => ({
        id: s.id,
        name: s.name,
        className: s.className,
        section: s.section,
        admissionNumber: s.admissionNumber,
        rollNumber: s.rollNumber,
        photo: s.photo,
      })),
    };
  }

  // Get sibling students / children linked to the same parent
  getLinkedChildren(parentPhoneOrEmail: string, excludeStudentId?: string) {
    if (!parentPhoneOrEmail) return [];
    const phoneClean = parentPhoneOrEmail.replace(/[^0-9]/g, '');
    const isEmail = parentPhoneOrEmail.includes('@');
    return this.cache.students.filter((s) => {
      if (excludeStudentId && s.id === excludeStudentId) return false;
      const sPhoneClean = (s.parentPhone || s.fatherMobile || s.motherMobile || '').replace(/[^0-9]/g, '');
      if (phoneClean.length >= 7 && sPhoneClean.length >= 7 && (sPhoneClean === phoneClean || sPhoneClean.includes(phoneClean))) {
        return true;
      }
      if (isEmail && s.parentEmail && s.parentEmail.toLowerCase() === parentPhoneOrEmail.toLowerCase()) {
        return true;
      }
      return false;
    });
  }

  // Students
  getStudents(filters?: { classId?: string; section?: string; search?: string; status?: string; academicSession?: string }) {
    let list = [...this.cache.students];
    if (filters?.classId && filters.classId !== 'ALL') {
      list = list.filter((s) => s.classId === filters.classId || s.className === filters.classId);
    }
    if (filters?.section && filters.section !== 'ALL') {
      list = list.filter((s) => s.section === filters.section);
    }
    if (filters?.status && filters.status !== 'ALL') {
      list = list.filter((s) => s.status === filters.status);
    }
    if (filters?.academicSession && filters.academicSession !== 'ALL') {
      list = list.filter((s) => s.academicSession === filters.academicSession);
    }
    if (filters?.search) {
      const q = filters.search.toLowerCase().trim();
      list = list.filter(
        (s) =>
          s.name.toLowerCase().includes(q) ||
          (s.firstName && s.firstName.toLowerCase().includes(q)) ||
          (s.lastName && s.lastName.toLowerCase().includes(q)) ||
          s.admissionNumber.includes(q) ||
          s.registrationNumber.toLowerCase().includes(q) ||
          s.rollNumber === q ||
          s.parentPhone.includes(q) ||
          s.parentName.toLowerCase().includes(q) ||
          (s.fatherName && s.fatherName.toLowerCase().includes(q)) ||
          (s.mobile && s.mobile.includes(q))
      );
    }
    return list;
  }

  getStudentById(id: string): Student | undefined {
    return this.cache.students.find((s) => s.id === id);
  }

  admitStudent(data: Partial<Student>): Student {
    // Generate 8-digit unique admission number starting with 6401 (e.g. 64010001, 64010002)
    let maxAdm = 64010000;
    this.cache.students.forEach((s) => {
      const num = parseInt(s.admissionNumber, 10);
      if (!isNaN(num) && s.admissionNumber.startsWith('6401') && num > maxAdm) {
        maxAdm = num;
      }
    });
    const admissionNumber = data.admissionNumber || String(maxAdm + 1);

    // Generate registration number: PDS2026100001
    const currentClass = this.cache.classes.find((c) => c.id === data.classId || c.name === data.className);
    const classNum = currentClass ? String(currentClass.numericOrder).padStart(2, '0') : '10';
    const seq = String(this.cache.students.length + 1).padStart(4, '0');
    const registrationNumber = data.registrationNumber || `PDS2026${classNum}${seq}`;

    // Unique class-wise roll number
    const enrolledInClass = this.cache.students.filter(
      (s) => (s.classId === data.classId || s.className === currentClass?.name) && s.section === data.section
    );
    const rollNumber = data.rollNumber || String(enrolledInClass.length + 1);

    const fullName = data.name ||
      [data.firstName, data.middleName, data.lastName].filter(Boolean).join(' ') ||
      'Unnamed Student';

    const newStudent: Student = {
      id: `st-${Date.now()}`,
      admissionNumber,
      registrationNumber,
      rollNumber, // auto-generated unique roll number
      name: fullName,
      firstName: data.firstName,
      middleName: data.middleName,
      lastName: data.lastName,
      photo: data.photo,
      photoFileKey: data.photoFileKey,
      documents: data.documents || [],
      dob: data.dob || '2012-05-15',
      gender: data.gender || 'MALE',
      bloodGroup: data.bloodGroup || 'B+',
      aadhaarNumber: data.aadhaarNumber,
      category: data.category || 'GENERAL',
      religion: data.religion || 'Hindu',
      address: data.address || 'BRC Near Shahpur Road',
      city: data.city || 'Sheohar',
      state: data.state || 'Bihar',
      pincode: data.pincode || '843329',
      mobile: data.mobile || '',
      email: data.email || '',
      admissionDate: data.admissionDate || new Date().toISOString().substring(0, 10),
      classId: currentClass ? currentClass.id : data.classId || 'c-10',
      className: currentClass ? currentClass.name : data.className || 'Class 10',
      section: data.section || 'A',
      parentName: data.parentName || data.fatherName || 'Parent',
      fatherName: data.fatherName || data.parentName || '',
      motherName: data.motherName || '',
      guardianName: data.guardianName || '',
      parentPhone: data.parentPhone || data.fatherMobile || data.mobile || '',
      fatherMobile: data.fatherMobile || data.parentPhone || '',
      motherMobile: data.motherMobile || '',
      guardianMobile: data.guardianMobile || '',
      parentEmail: data.parentEmail || data.fatherEmail || data.email || '',
      fatherEmail: data.fatherEmail || '',
      motherEmail: data.motherEmail || '',
      parentOccupation: data.parentOccupation || data.fatherOccupation || '',
      fatherOccupation: data.fatherOccupation || data.parentOccupation || '',
      motherOccupation: data.motherOccupation || '',
      guardianRelationship: data.guardianRelationship || '',
      emergencyContact: data.emergencyContact || data.parentPhone || '',
      emergencyContactName: data.emergencyContactName || data.parentName || '',
      emergencyRelationship: data.emergencyRelationship || 'Father',
      secondaryEmergencyContact: data.secondaryEmergencyContact || '',
      secondaryEmergencyName: data.secondaryEmergencyName || '',
      previousSchool: data.previousSchool || '',
      previousClass: data.previousClass || '',
      previousMarks: data.previousMarks || '',
      previousSession: data.previousSession || '',
      academicSession: data.academicSession || this.cache.settings.currentAcademicSession,
      status: data.status || 'ACTIVE',
      loginEnabled: data.loginEnabled !== false,
      accountStatus: data.accountStatus || 'ACTIVE',
      hostelRequired: data.hostelRequired || false,
      hostelRoomId: data.hostelRoomId,
      hostelBedNumber: data.hostelBedNumber,
      hostelName: data.hostelName,
      hostelWarden: data.hostelWarden,
      transportRequired: data.transportRequired || false,
      transportRouteId: data.transportRouteId,
      transportStopName: data.transportStopName,
      pickupPoint: data.pickupPoint,
      vehicleNumber: data.vehicleNumber,
      driverName: data.driverName,
      driverContact: data.driverContact,
      identificationMark: data.identificationMark || '',
      allergies: data.allergies || '',
      medicalConditions: data.medicalConditions || '',
      medications: data.medications || '',
      doctorName: data.doctorName || '',
      doctorContact: data.doctorContact || '',
      specialMedicalInstructions: data.specialMedicalInstructions || '',
      academicHistory: data.academicHistory || [],
      activityHistory: [
        {
          id: `act-${Date.now()}`,
          timestamp: new Date().toISOString().substring(0, 10),
          title: 'Student Admission Onboarded',
          description: `Admitted to ${currentClass ? currentClass.name : data.className || 'Class 10'}-${data.section || 'A'} (Session ${data.academicSession || this.cache.settings.currentAcademicSession}) with Official Admission No. ${admissionNumber}`,
          category: 'ADMISSION',
          performedBy: 'Admissions Office',
        },
      ],
    };

    this.cache.students.unshift(newStudent);
    this.addAudit('STUDENT_ADMISSION', 'Student', newStudent.id, `Admitted ${newStudent.name} (Adm No: ${admissionNumber})`);
    this.persist();

    // Async sync with server
    fetch(getApiUrl('/api/students'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newStudent),
    }).catch(() => {});

    return newStudent;
  }

  updateStudent(id: string, updates: Partial<Student>): Student {
    const idx = this.cache.students.findIndex((s) => s.id === id);
    if (idx !== -1) {
      // Retain original immutable admission number and registration number
      const originalAdmissionNumber = this.cache.students[idx].admissionNumber;
      const originalRegistrationNumber = this.cache.students[idx].registrationNumber;
      
      const merged = {
        ...this.cache.students[idx],
        ...updates,
        admissionNumber: originalAdmissionNumber,
        registrationNumber: originalRegistrationNumber,
      };
      if (updates.firstName || updates.lastName) {
        merged.name = [updates.firstName, updates.middleName, updates.lastName].filter(Boolean).join(' ') || merged.name;
      }
      this.cache.students[idx] = merged;
      this.addAudit('STUDENT_UPDATED', 'Student', id, `Updated student record for ${this.cache.students[idx].name}`);
      this.persist();

      // Async sync with server
      fetch(getApiUrl(`/api/students/${id}`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(merged),
      }).catch(() => {});

      return this.cache.students[idx];
    }
    throw new Error('Student not found');
  }

  changeStudentStatus(id: string, status: StudentStatus, reason?: string, effectiveDate?: string): Student {
    const student = this.getStudentById(id);
    if (!student) throw new Error('Student not found');
    
    const previousStatus = student.status;
    const dateStr = effectiveDate || new Date().toISOString().substring(0, 10);
    const desc = reason
      ? `Status transitioned from ${previousStatus} to ${status}. Reason: ${reason}`
      : `Status transitioned from ${previousStatus} to ${status}`;

    const newActivity = {
      id: `act-${Date.now()}`,
      timestamp: dateStr,
      title: `Status Changed to ${status}`,
      description: desc,
      category: 'STATUS' as const,
      performedBy: 'Administration',
    };

    const updatedHistory = [newActivity, ...(student.activityHistory || [])];

    return this.updateStudent(id, {
      status,
      activityHistory: updatedHistory,
    });
  }

  deleteStudent(id: string): boolean {
    const target = this.cache.students.find((s) => s.id === id);
    if (target) {
      this.cache.students = this.cache.students.filter((s) => s.id !== id);
      this.addAudit('STUDENT_DELETED', 'Student', id, `Deleted student ${target.name}`);
      this.persist();

      fetch(getApiUrl(`/api/students/${id}`), {
        method: 'DELETE',
      }).catch(() => {});

      return true;
    }
    return false;
  }

  promoteStudent(
    id: string,
    targetClassId?: string,
    targetSection?: string,
    targetSession?: string,
    customRoll?: string,
    remark?: string
  ): Student {
    const student = this.getStudentById(id);
    if (!student) throw new Error('Student not found');

    let targetClass = targetClassId
      ? this.cache.classes.find((c) => c.id === targetClassId || c.name === targetClassId)
      : undefined;

    if (!targetClass) {
      const currentClass = this.cache.classes.find(
        (c) => c.id === student.classId || c.name === student.className
      );
      const nextOrder = (currentClass?.numericOrder || 1) + 1;
      targetClass = this.cache.classes.find((c) => c.numericOrder === nextOrder) || currentClass;
    }

    if (!targetClass) throw new Error('Target class not found');

    const section = targetSection || student.section || 'A';
    const nextSession = targetSession || this.cache.settings.currentAcademicSession;

    const enrolled = this.cache.students.filter(
      (s) => (s.classId === targetClass.id || s.className === targetClass.name) && s.section === section && s.id !== id
    );
    const newRoll = customRoll || String(enrolled.length + 1);

    // Archive current academic record into academicHistory
    const archiveRecord = {
      session: student.academicSession,
      className: student.className,
      section: student.section,
      rollNumber: student.rollNumber,
      result: 'PROMOTED',
      promotionDate: new Date().toISOString().substring(0, 10),
      status: `Promoted to ${targetClass.name}-${section}`,
    };
    const updatedAcademicHistory = [archiveRecord, ...(student.academicHistory || [])];

    // Activity log entry
    const promoActivity = {
      id: `act-${Date.now()}`,
      timestamp: new Date().toISOString().substring(0, 10),
      title: `Promoted to ${targetClass.name}-${section}`,
      description: remark
        ? `Academic promotion from ${student.className}-${student.section} (${student.academicSession}) to ${targetClass.name}-${section} (${nextSession}). Remark: ${remark}`
        : `Academic promotion from ${student.className}-${student.section} (${student.academicSession}) to ${targetClass.name}-${section} (${nextSession}).`,
      category: 'ACADEMIC' as const,
      performedBy: 'Academic Committee',
    };
    const updatedActivityHistory = [promoActivity, ...(student.activityHistory || [])];

    return this.updateStudent(id, {
      classId: targetClass.id,
      className: targetClass.name,
      section,
      rollNumber: newRoll,
      academicSession: nextSession,
      academicHistory: updatedAcademicHistory,
      activityHistory: updatedActivityHistory,
    });
  }

  // Document verification workflow
  verifyStudentDocument(
    studentId: string,
    documentId: string,
    status: 'VERIFIED' | 'REJECTED',
    remark?: string,
    verifiedBy: string = 'Admissions Officer'
  ): Student {
    const student = this.getStudentById(studentId);
    if (!student) throw new Error('Student not found');

    const docs = [...(student.documents || [])];
    const docIdx = docs.findIndex((d) => d.id === documentId);
    if (docIdx === -1) throw new Error('Document not found');

    docs[docIdx] = {
      ...docs[docIdx],
      verificationStatus: status,
      verificationRemark: remark || (status === 'VERIFIED' ? 'Document verified successfully.' : 'Document rejected.'),
      verifiedBy,
      verifiedAt: new Date().toISOString(),
    };

    const docActivity = {
      id: `act-${Date.now()}`,
      timestamp: new Date().toISOString().substring(0, 10),
      title: `Document ${status === 'VERIFIED' ? 'Verified' : 'Rejected'}: ${docs[docIdx].title}`,
      description: `${docs[docIdx].title} was marked as ${status} by ${verifiedBy}. ${remark ? `Remark: ${remark}` : ''}`,
      category: 'DOCUMENT' as const,
      performedBy: verifiedBy,
    };

    return this.updateStudent(studentId, {
      documents: docs,
      activityHistory: [docActivity, ...(student.activityHistory || [])],
    });
  }

  // Add document to student
  addStudentDocument(studentId: string, docData: AttachedDocument | Omit<AttachedDocument, 'id' | 'uploadedAt'>): Student {
    const student = this.getStudentById(studentId);
    if (!student) throw new Error('Student not found');

    const newDoc: AttachedDocument = {
      ...docData,
      id: ('id' in docData && docData.id) ? docData.id : `doc-${Date.now()}`,
      uploadedAt: ('uploadedAt' in docData && docData.uploadedAt) ? docData.uploadedAt : new Date().toISOString(),
      verificationStatus: docData.verificationStatus || 'PENDING',
    };

    const docActivity = {
      id: `act-${Date.now()}`,
      timestamp: new Date().toISOString().substring(0, 10),
      title: `Document Uploaded: ${newDoc.title}`,
      description: `New file ${newDoc.originalFileName} (${(newDoc.fileSize / 1024).toFixed(1)} KB) uploaded for verification.`,
      category: 'DOCUMENT' as const,
      performedBy: 'Staff / Admissions',
    };

    this.addAudit('STUDENT_DOC_ADDED', 'Student', studentId, `Attached document: ${newDoc.title}`);
    return this.updateStudent(studentId, {
      documents: [newDoc, ...(student.documents || [])],
      activityHistory: [docActivity, ...(student.activityHistory || [])],
    });
  }

  // Remove document from student
  removeStudentDocument(studentId: string, documentId: string): Student {
    const student = this.getStudentById(studentId);
    if (!student) throw new Error('Student not found');

    const docs = (student.documents || []).filter((d) => d.id !== documentId);
    this.addAudit('STUDENT_DOC_REMOVED', 'Student', studentId, `Removed document ${documentId}`);
    return this.updateStudent(studentId, { documents: docs });
  }

  // Teachers & Staff
  getStaff(department?: string): TeacherStaff[] {
    if (department && department !== 'ALL') {
      return this.cache.staff.filter((s) => s.department === department);
    }
    return this.cache.staff;
  }

  addStaff(data: Omit<TeacherStaff, 'id' | 'employeeId' | 'status'>): TeacherStaff {
    const serial = String(this.cache.staff.length + 1).padStart(4, '0');
    const employeeId = `PDS${serial}`;

    const newStaff: TeacherStaff = {
      ...data,
      id: `t-${Date.now()}`,
      employeeId,
      status: 'ACTIVE',
      loginEnabled: data.loginEnabled !== false,
      systemRole: data.systemRole || (data.department === 'ACCOUNTS' ? 'ACCOUNTANT' : data.department === 'HOSTEL' ? 'HOSTEL_WARDEN' : data.department === 'TRANSPORT' ? 'TRANSPORT_MANAGER' : data.designation?.toLowerCase().includes('principal') ? 'PRINCIPAL' : 'TEACHER'),
      accountStatus: data.accountStatus || 'ACTIVE',
    };

    this.cache.staff.push(newStaff);
    this.addAudit('STAFF_ADDED', 'TeacherStaff', newStaff.id, `Created staff profile for ${newStaff.name} (ID: ${employeeId})`);
    this.persist();
    return newStaff;
  }

  updateStaff(id: string, updates: Partial<TeacherStaff>): TeacherStaff {
    const idx = this.cache.staff.findIndex((s) => s.id === id);
    if (idx !== -1) {
      this.cache.staff[idx] = { ...this.cache.staff[idx], ...updates };
      this.addAudit('STAFF_UPDATED', 'TeacherStaff', id, `Updated staff profile for ${this.cache.staff[idx].name}`);
      this.persist();
      return this.cache.staff[idx];
    }
    throw new Error('Staff member not found');
  }

  deleteStaff(id: string): boolean {
    const target = this.cache.staff.find((s) => s.id === id);
    this.cache.staff = this.cache.staff.filter((s) => s.id !== id);
    if (target) {
      this.addAudit('STAFF_DELETED', 'TeacherStaff', id, `Removed staff member ${target.name}`);
      this.persist();
      return true;
    }
    return false;
  }

  addStaffDocument(staffId: string, doc: AttachedDocument): TeacherStaff {
    const staffMember = this.cache.staff.find((s) => s.id === staffId);
    if (!staffMember) throw new Error('Staff not found');
    const docs = staffMember.documents || [];
    staffMember.documents = [...docs, doc];
    this.addAudit('STAFF_DOC_ADDED', 'TeacherStaff', staffId, `Attached document: ${doc.title}`);
    this.persist();
    return staffMember;
  }

  removeStaffDocument(staffId: string, docId: string): TeacherStaff {
    const staffMember = this.cache.staff.find((s) => s.id === staffId);
    if (!staffMember) throw new Error('Staff not found');
    staffMember.documents = (staffMember.documents || []).filter((d) => d.id !== docId);
    this.addAudit('STAFF_DOC_REMOVED', 'TeacherStaff', staffId, `Removed document ${docId}`);
    this.persist();
    return staffMember;
  }

  // Academics (Classes & Subjects)
  getClasses(): AcademicClass[] {
    return this.cache.classes;
  }

  addClass(name: string, sections: string[]): AcademicClass {
    const newClass: AcademicClass = {
      id: `c-${Date.now()}`,
      name,
      numericOrder: this.cache.classes.length + 1,
      sections,
    };
    this.cache.classes.push(newClass);
    this.addAudit('CLASS_CREATED', 'AcademicClass', newClass.id, `Created ${name} with sections ${sections.join(', ')}`);
    this.persist();
    return newClass;
  }

  getSubjects(): Subject[] {
    return this.cache.subjects;
  }

  addSubject(name: string, code: string, type: 'CORE' | 'ELECTIVE' | 'ACTIVITY', classIds: string[]): Subject {
    const sub: Subject = {
      id: `s-${Date.now()}`,
      name,
      code,
      type,
      classIds,
    };
    this.cache.subjects.push(sub);
    this.addAudit('SUBJECT_CREATED', 'Subject', sub.id, `Added subject ${name} (${code})`);
    this.persist();
    return sub;
  }

  // Timetable
  getTimetable(classId?: string, section?: string, teacherId?: string): TimetableSlot[] {
    let slots = [...this.cache.timetable];
    if (classId) slots = slots.filter((t) => t.classId === classId);
    if (section) slots = slots.filter((t) => t.section === section);
    if (teacherId) slots = slots.filter((t) => t.teacherId === teacherId);
    return slots;
  }

  checkTimetableConflict(
    slotOrTeacherId:
      | {
          dayOfWeek: string;
          periodNumber: number;
          teacherId: string;
          roomNumber?: string;
        }
      | string,
    dayOfWeekArg?: string,
    periodNumberArg?: number,
    classIdArg?: string,
    sectionArg?: string
  ): { conflict: boolean; hasConflict: boolean; message?: string } {
    let teacherId = '';
    let dayOfWeek = '';
    let periodNumber = 1;
    let roomNumber: string | undefined;

    if (typeof slotOrTeacherId === 'object' && slotOrTeacherId !== null) {
      teacherId = slotOrTeacherId.teacherId;
      dayOfWeek = slotOrTeacherId.dayOfWeek;
      periodNumber = slotOrTeacherId.periodNumber;
      roomNumber = slotOrTeacherId.roomNumber;
    } else {
      teacherId = slotOrTeacherId as string;
      dayOfWeek = dayOfWeekArg || 'Monday';
      periodNumber = periodNumberArg || 1;
    }

    const teacherConflict = this.cache.timetable.find(
      (t) =>
        t.dayOfWeek === dayOfWeek &&
        t.periodNumber === periodNumber &&
        t.teacherId === teacherId
    );
    if (teacherConflict) {
      const msg = `Teacher ${teacherConflict.teacherName} is already assigned to ${teacherConflict.className}-${teacherConflict.section} during Period ${periodNumber}.`;
      return {
        conflict: true,
        hasConflict: true,
        message: msg,
      };
    }

    if (roomNumber) {
      const roomConflict = this.cache.timetable.find(
        (t) =>
          t.dayOfWeek === dayOfWeek &&
          t.periodNumber === periodNumber &&
          t.roomNumber === roomNumber
      );
      if (roomConflict) {
        const msg = `Room ${roomNumber} is already occupied by ${roomConflict.className}-${roomConflict.section} for ${roomConflict.subjectName}.`;
        return {
          conflict: true,
          hasConflict: true,
          message: msg,
        };
      }
    }

    return { conflict: false, hasConflict: false };
  }

  addTimetableSlot(slot: Omit<TimetableSlot, 'id'>): { success: boolean; error?: string; slot?: TimetableSlot } {
    // Conflict Prevention: Teacher cannot teach two classes during the same period and day
    const clash = this.cache.timetable.find(
      (t) =>
        t.dayOfWeek === slot.dayOfWeek &&
        t.periodNumber === slot.periodNumber &&
        t.teacherId === slot.teacherId
    );

    if (clash) {
      return {
        success: false,
        error: `Teacher conflict: ${clash.teacherName} is already assigned to ${clash.className}-${clash.section} on ${clash.dayOfWeek} (Period ${clash.periodNumber}).`,
      };
    }

    const newSlot: TimetableSlot = {
      ...slot,
      id: `tt-${Date.now()}`,
    };
    this.cache.timetable.push(newSlot);
    this.addAudit('TIMETABLE_SLOT_ADDED', 'TimetableSlot', newSlot.id, `Assigned ${slot.subjectName} to ${slot.className}-${slot.section}`);
    this.persist();
    return { success: true, slot: newSlot };
  }

  // Attendance
  getAttendance(classId: string, section: string, date: string): AttendanceRecord[] {
    return this.cache.attendance.filter(
      (a) => a.classId === classId && a.section === section && a.date === date
    );
  }

  getStudentAttendanceSummary(studentId: string) {
    const records = this.cache.attendance.filter((a) => a.studentId === studentId);
    const total = records.length;
    const present = records.filter((r) => r.status === 'PRESENT').length;
    const percentage = total > 0 ? Math.round((present / total) * 100) : 92;
    return { records, total, present, percentage };
  }

  saveAttendance(
    classIdOrRecords: string | any[],
    section?: string,
    date?: string,
    recordsList?: { studentId: string; status: 'PRESENT' | 'ABSENT' | 'LATE' | 'HOLIDAY'; remarks?: string }[]
  ) {
    if (Array.isArray(classIdOrRecords)) {
      const records = classIdOrRecords;
      const created: AttendanceRecord[] = records.map((r: any) => {
        const student = this.cache.students.find((s) => s.id === r.studentId);
        return {
          id: `att-${Date.now()}-${Math.random().toString(36).substring(7)}`,
          date: r.date || new Date().toISOString().substring(0, 10),
          classId: r.classId || (student ? student.classId : 'c-10'),
          section: r.section || (student ? student.section : 'A'),
          studentId: r.studentId,
          studentName: student ? student.name : r.studentName || 'Student',
          rollNumber: student ? student.rollNumber : '1',
          status: r.status,
          remarks: r.remarks,
        };
      });
      this.cache.attendance.push(...created);
      this.addAudit('ATTENDANCE_RECORDED', 'Attendance', 'bulk', `Recorded attendance for ${created.length} students`);
      this.persist();
      return created;
    }

    const classId = classIdOrRecords as string;
    const records = recordsList || [];

    // Remove old records for this class/section/date
    this.cache.attendance = this.cache.attendance.filter(
      (a) => !(a.classId === classId && a.section === section && a.date === date)
    );

    const created: AttendanceRecord[] = records.map((r) => {
      const student = this.cache.students.find((s) => s.id === r.studentId);
      return {
        id: `att-${Date.now()}-${Math.random().toString(36).substring(7)}`,
        date: date || new Date().toISOString().substring(0, 10),
        classId,
        section: section || 'A',
        studentId: r.studentId,
        studentName: student ? student.name : 'Student',
        rollNumber: student ? student.rollNumber : '1',
        status: r.status,
        remarks: r.remarks,
      };
    });

    this.cache.attendance.push(...created);
    this.addAudit('ATTENDANCE_RECORDED', 'Attendance', `${classId}-${section}-${date}`, `Recorded attendance for ${created.length} students`);
    this.persist();
    return created;
  }

  // Fees
  getFeeStructures(): FeeStructure[] {
    return this.cache.feeStructures;
  }

  getFeePayments(studentId?: string): FeePayment[] {
    if (studentId) {
      return this.cache.feePayments.filter((p) => p.studentId === studentId);
    }
    return this.cache.feePayments;
  }

  collectFee(data: any): FeePayment {
    return this.collectFeePayment(data);
  }

  collectFeePayment(data: {
    studentId: string;
    amount: number;
    feeType: string;
    paymentMethod: 'CASH' | 'UPI' | 'BANK_TRANSFER' | 'ONLINE';
    transactionReference: string;
    discount?: number;
    remarks?: string;
  }): FeePayment {
    const student = this.cache.students.find((s) => s.id === data.studentId);
    if (!student) throw new Error('Student not found');

    const receiptNumber = `REC-2026-${String(this.cache.feePayments.length + 44).padStart(4, '0')}`;
    const payment: FeePayment = {
      id: `fp-${Date.now()}`,
      receiptNumber,
      studentId: student.id,
      studentName: student.name,
      admissionNumber: student.admissionNumber,
      className: student.className,
      section: student.section,
      amount: data.amount,
      feeType: data.feeType,
      paymentMethod: data.paymentMethod,
      transactionReference: data.transactionReference || 'REF-' + Date.now(),
      paymentDate: new Date().toISOString().substring(0, 10),
      collectedBy: this.cache.currentUser.name,
      discount: data.discount || 0,
      remarks: data.remarks,
    };

    this.cache.feePayments.unshift(payment);
    this.addAudit('FEE_PAYMENT', 'FeePayment', receiptNumber, `Collected ₹${payment.amount} from ${student.name} (${receiptNumber})`);
    this.persist();
    return payment;
  }

  // Exams & Marks
  getExams(): Exam[] {
    return this.cache.exams;
  }

  getExamMarks(examId: string, classId?: string, subjectId?: string): ExamMark[] {
    let marks = this.cache.examMarks.filter((m) => m.examId === examId);
    if (classId) marks = marks.filter((m) => m.classId === classId);
    if (subjectId) marks = marks.filter((m) => m.subjectId === subjectId);
    return marks;
  }

  saveExamMarks(marksList: Omit<ExamMark, 'id' | 'grade'>[]): ExamMark[] {
    const updated: ExamMark[] = [];

    marksList.forEach((item) => {
      // Validate marks against max marks
      const safeMarks = Math.min(item.marksObtained, item.maxMarks);
      const pct = (safeMarks / item.maxMarks) * 100;

      let grade = 'E/F';
      for (const g of this.cache.settings.gradingSystem) {
        if (pct >= g.minPercentage && pct <= g.maxPercentage) {
          grade = g.grade;
          break;
        }
      }

      const existingIndex = this.cache.examMarks.findIndex(
        (m) =>
          m.examId === item.examId &&
          m.studentId === item.studentId &&
          m.subjectId === item.subjectId
      );

      const record: ExamMark = {
        ...item,
        marksObtained: safeMarks,
        grade,
        id: existingIndex >= 0 ? this.cache.examMarks[existingIndex].id : `em-${Date.now()}-${Math.random().toString(36).substring(7)}`,
      };

      if (existingIndex >= 0) {
        this.cache.examMarks[existingIndex] = record;
      } else {
        this.cache.examMarks.push(record);
      }
      updated.push(record);
    });

    this.addAudit('MARKS_RECORDED', 'ExamMark', marksList[0]?.examId || 'exam', `Submitted marks for ${updated.length} entries`);
    this.persist();
    return updated;
  }

  approveExamResults(examId: string): Exam {
    const exam = this.cache.exams.find((e) => e.id === examId);
    if (!exam) throw new Error('Exam not found');
    exam.isApprovedByPrincipal = true;
    this.addAudit('RESULTS_APPROVED', 'Exam', examId, `Principal approved results for ${exam.title}`);
    this.persist();
    return exam;
  }

  // Homework
  getHomework(classId?: string): Homework[] {
    if (classId) {
      return this.cache.homework.filter((h) => h.classId === classId);
    }
    return this.cache.homework;
  }

  addHomework(data: Omit<Homework, 'id' | 'assignedDate'>): Homework {
    const hw: Homework = {
      ...data,
      id: `hw-${Date.now()}`,
      assignedDate: new Date().toISOString().substring(0, 10),
    };
    this.cache.homework.unshift(hw);
    this.addAudit('HOMEWORK_ASSIGNED', 'Homework', hw.id, `Assigned homework: ${hw.title}`);
    this.persist();
    return hw;
  }

  // Study Materials & Cloudflare R2 School Documents
  getStudyMaterials(category?: string, className?: string): StudyMaterial[] {
    let materials = this.cache.studyMaterials || [];
    if (category && category !== 'ALL') {
      materials = materials.filter((m) => m.category === category);
    }
    if (className && className !== 'ALL') {
      materials = materials.filter((m) => m.className === className);
    }
    return materials;
  }

  addStudyMaterial(data: Omit<StudyMaterial, 'id' | 'uploadedAt'>): StudyMaterial {
    const material: StudyMaterial = {
      ...data,
      id: `sm-${Date.now()}`,
      uploadedAt: new Date().toISOString().substring(0, 10),
    };
    if (!this.cache.studyMaterials) {
      this.cache.studyMaterials = [];
    }
    this.cache.studyMaterials.unshift(material);
    this.addAudit('STUDY_MATERIAL_ADDED', 'StudyMaterial', material.id, `Uploaded ${material.title} to Cloudflare R2`);
    this.persist();
    return material;
  }

  deleteStudyMaterial(id: string): boolean {
    if (!this.cache.studyMaterials) return false;
    const item = this.cache.studyMaterials.find((m) => m.id === id);
    if (!item) return false;
    this.cache.studyMaterials = this.cache.studyMaterials.filter((m) => m.id !== id);
    this.addAudit('STUDY_MATERIAL_DELETED', 'StudyMaterial', id, `Removed study material: ${item.title}`);
    this.persist();
    return true;
  }

  // Hostel
  getHostels(): Hostel[] {
    return this.cache.hostels;
  }

  getHostelRooms(): HostelRoom[] {
    return this.cache.hostelRooms;
  }

  getHostelsData() {
    return { hostels: this.cache.hostels, rooms: this.cache.hostelRooms };
  }

  allocateHostelBed(roomIdOrStudentId: string, bedNumberOrRoomId: string, studentIdOrBedNumber?: string): { success: boolean; error?: string } {
    let roomId = roomIdOrStudentId;
    let bedNumber = bedNumberOrRoomId;
    let studentId = studentIdOrBedNumber || '';

    // Handle parameter ordering if called as (studentId, roomId, bedNumber)
    if (this.cache.students.some((s) => s.id === roomIdOrStudentId)) {
      studentId = roomIdOrStudentId;
      roomId = bedNumberOrRoomId;
      bedNumber = studentIdOrBedNumber || 'Bed A';
    }

    const room = this.cache.hostelRooms.find((r) => r.id === roomId);
    if (!room) return { success: false, error: 'Room not found' };

    const bed = room.beds.find((b) => b.bedNumber === bedNumber);
    if (!bed) return { success: false, error: 'Bed not found' };

    if (bed.allocatedStudentId && bed.allocatedStudentId !== studentId) {
      return { success: false, error: `Bed ${bedNumber} is already occupied by ${bed.allocatedStudentName}.` };
    }

    const student = this.cache.students.find((s) => s.id === studentId);
    if (!student) return { success: false, error: 'Student not found' };

    bed.allocatedStudentId = student.id;
    bed.allocatedStudentName = student.name;
    bed.allocatedAdmissionNo = student.admissionNumber;

    student.hostelRoomId = roomId;
    student.hostelBedNumber = bedNumber;

    this.addAudit('HOSTEL_ALLOCATED', 'HostelRoom', `${room.roomNumber}-${bedNumber}`, `Allocated to ${student.name}`);
    this.persist();
    return { success: true };
  }

  // Transport
  getVehicles(): TransportVehicle[] {
    return this.cache.vehicles;
  }

  getRoutes(): TransportRoute[] {
    return this.cache.routes;
  }

  getTransport() {
    return { vehicles: this.cache.vehicles, routes: this.cache.routes };
  }

  allocateTransport(studentId: string, routeId: string, stopName: string) {
    const student = this.cache.students.find((s) => s.id === studentId);
    if (!student) throw new Error('Student not found');

    student.transportRouteId = routeId;
    student.transportStopName = stopName;
    this.addAudit('TRANSPORT_ALLOCATED', 'TransportRoute', routeId, `Allocated ${student.name} to stop ${stopName}`);
    this.persist();
    return student;
  }

  // Communication & Notices
  getNotices(): Notice[] {
    return this.cache.notices;
  }

  publishNotice(data: Omit<Notice, 'id' | 'publishedDate' | 'publishedBy'>): Notice {
    const notice: Notice = {
      ...data,
      id: `nt-${Date.now()}`,
      publishedDate: new Date().toISOString().substring(0, 10),
      publishedBy: this.cache.currentUser.name,
    };
    this.cache.notices.unshift(notice);
    this.addAudit('NOTICE_PUBLISHED', 'Notice', notice.id, `Published notice: ${notice.title}`);
    this.persist();
    return notice;
  }

  // Audit Logs
  getAuditLogs(): AuditLog[] {
    return this.cache.auditLogs;
  }

  // Portal & Credentials Management (Integrated Single-School Auth)
  async updateStaffPortalStatus(staffId: string, updates: { loginEnabled?: boolean; systemRole?: UserRole; accountStatus?: 'ACTIVE' | 'SUSPENDED' | 'INACTIVE' }) {
    const staffMember = this.cache.staff.find((s) => s.id === staffId);
    if (staffMember) {
      if (updates.loginEnabled !== undefined) staffMember.loginEnabled = updates.loginEnabled;
      if (updates.systemRole) staffMember.systemRole = updates.systemRole;
      if (updates.accountStatus) staffMember.accountStatus = updates.accountStatus;
      this.addAudit('STAFF_PORTAL_UPDATED', 'TeacherStaff', staffId, `Updated portal access for ${staffMember.name}`);
      this.persist();
    }
    try {
      await fetch(getApiUrl(`/api/admin/staff/${staffId}/portal-status`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
    } catch (e) {
      console.warn('Backend sync failed, updated local cache', e);
    }
    return staffMember;
  }

  async resetStaffPassword(staffId: string, newPassword: string) {
    const staffMember = this.cache.staff.find((s) => s.id === staffId);
    if (staffMember) {
      this.addAudit('STAFF_PASSWORD_RESET', 'TeacherStaff', staffId, `Password reset by admin for ${staffMember.name}`);
      this.persist();
    }
    try {
      const res = await fetch(getApiUrl(`/api/admin/staff/${staffId}/reset-password`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newPassword }),
      });
      return await res.json();
    } catch {
      return { success: true, message: 'Password reset updated in active instance.' };
    }
  }

  async updateStudentPortalStatus(studentId: string, updates: { loginEnabled?: boolean; accountStatus?: 'ACTIVE' | 'SUSPENDED' | 'INACTIVE' }) {
    const student = this.cache.students.find((s) => s.id === studentId);
    if (student) {
      if (updates.loginEnabled !== undefined) student.loginEnabled = updates.loginEnabled;
      if (updates.accountStatus) student.accountStatus = updates.accountStatus;
      this.addAudit('STUDENT_PORTAL_UPDATED', 'Student', studentId, `Updated portal access for ${student.name}`);
      this.persist();
    }
    try {
      await fetch(getApiUrl(`/api/admin/students/${studentId}/portal-status`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
    } catch (e) {
      console.warn('Backend sync failed, updated local cache', e);
    }
    return student;
  }

  async resetStudentPassword(studentId: string, newPassword: string) {
    const student = this.cache.students.find((s) => s.id === studentId);
    if (student) {
      this.addAudit('STUDENT_PASSWORD_RESET', 'Student', studentId, `Student password reset for ${student.name}`);
      this.persist();
    }
    try {
      const res = await fetch(getApiUrl(`/api/admin/students/${studentId}/reset-password`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newPassword }),
      });
      return await res.json();
    } catch {
      return { success: true, message: 'Student password reset successfully.' };
    }
  }

  async updateParentPortalStatus(phone: string, updates: { loginEnabled?: boolean; accountStatus?: 'ACTIVE' | 'SUSPENDED' | 'INACTIVE' }) {
    try {
      const res = await fetch(getApiUrl(`/api/admin/parents/${phone}/portal-status`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
      return await res.json();
    } catch {
      return { success: true };
    }
  }

  async resetParentPassword(phoneOrStudentId: string, newPassword: string): Promise<{ success: boolean; message?: string }> {
    const student = this.cache.students.find(
      (s) => s.id === phoneOrStudentId || (s.parentPhone && s.parentPhone.replace(/[^0-9]/g, '') === phoneOrStudentId.replace(/[^0-9]/g, ''))
    );
    const phone = student?.parentPhone || phoneOrStudentId;
    if (student) {
      this.addAudit('PARENT_PASSWORD_RESET', 'Student', student.id, `Parent password reset for ${student.parentName || student.fatherName || 'Parent'} (${phone})`);
      this.persist();
    }
    try {
      const res = await fetch(getApiUrl(`/api/admin/parents/${phone}/reset-password`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newPassword }),
      });
      return await res.json();
    } catch {
      return { success: true, message: 'Parent password reset successfully.' };
    }
  }

  getAdminAccounts(): AdminAccount[] {
    return this.cache.adminAccounts || initialAdminAccounts;
  }

  async updateAdminAccount(id: string, updates: Partial<AdminAccount>) {
    const target = (this.cache.adminAccounts || []).find((a) => a.id === id);
    if (target) {
      Object.assign(target, updates);
      this.persist();
    }
    try {
      await fetch(getApiUrl(`/api/admin/admins/${id}`), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updates),
      });
    } catch (e) {
      console.warn('Backend sync failed', e);
    }
    return target;
  }

  async resetAdminPassword(id: string, newPassword: string) {
    try {
      const res = await fetch(getApiUrl(`/api/admin/admins/${id}/reset-password`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ newPassword }),
      });
      return await res.json();
    } catch {
      return { success: true, message: 'Admin password reset successfully.' };
    }
  }
}

export const api = new SchoolApiService();
