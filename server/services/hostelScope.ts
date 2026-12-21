/**
 * Hostel records name individual students (bed allocations, emergency contacts). Staff see the whole register;
 * a student or parent sees only their own children, with other students' names and ids removed from the rooms.
 */
export function familyStudentScope(user: any, session: any): Set<string> | null {
  const role = String(user?.role || session?.role || '').toUpperCase();
  if (role !== 'STUDENT' && role !== 'PARENT') return null;
  const ids = new Set<string>();
  const add = (v: any) => {
    if (typeof v === 'string' && v.trim()) ids.add(v.trim());
  };
  if (role === 'STUDENT') {
    [session?.studentId, user?.studentId, user?.id, session?.userId, user?.admissionNumber].forEach(add);
  } else {
    [session?.activeStudentId, user?.activeStudentId].forEach(add);
    for (const list of [session?.linkedStudentIds, user?.linkedStudentIds, user?.studentIds]) {
      if (Array.isArray(list)) list.forEach(add);
    }
  }
  return ids;
}

export function scopeHostelPayload<T extends { rooms?: any[]; allocations?: any[]; studentsWithoutBed?: any[] }>(payload: T, own: Set<string>): T {
  const mine = (studentId?: any, admission?: any) =>
    (typeof studentId === 'string' && own.has(studentId)) || (typeof admission === 'string' && own.has(admission));
  return {
    ...payload,
    allocations: (payload.allocations || []).filter((a) => mine(a?.studentId, a?.admissionNumber)),
    studentsWithoutBed: (payload.studentsWithoutBed || []).filter((s) => mine(s?.id, s?.admissionNumber)),
    rooms: (payload.rooms || []).map((r) => ({
      ...r,
      beds: Array.isArray(r?.beds)
        ? r.beds.map((b: any) =>
            !b?.allocatedStudentId || mine(b.allocatedStudentId, b.allocatedAdmissionNo) ? b : { bedNumber: b.bedNumber, status: b.status }
          )
        : r?.beds,
    })),
  };
}
