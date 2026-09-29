import React, { useState, useEffect } from 'react';
import {
  AlertCircle,
  ArrowRightLeft,
  Bed,
  Building2,
  CheckCircle2,
  Clock,
  DoorOpen,
  Edit2,
  Layers,
  LogOut,
  Phone,
  Plus,
  PlusCircle,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { Hostel, HostelRoom, HostelBed, HostelAllocation, Student } from '../../types';
import { api } from '../../services/api';
import { authService } from '../../services/authService';

export const HostelView: React.FC = () => {
  const [hostels, setHostels] = useState<Hostel[]>(() => api.getHostels());
  const [rooms, setRooms] = useState<HostelRoom[]>(() => api.getHostelRooms());
  const [allocations, setAllocations] = useState<HostelAllocation[]>(() => api.getHostelAllocations());
  const [students, setStudents] = useState<Student[]>(() => api.getStudents());
  const [loading, setLoading] = useState(false);
  const [actionSuccessMsg, setActionSuccessMsg] = useState<string | null>(null);
  const [actionErrorMsg, setActionErrorMsg] = useState<string | null>(null);

  // Active hostel & floor filters
  const [selectedHostelId, setSelectedHostelId] = useState<string>(() => hostels[0]?.id || '');
  const [selectedFloor, setSelectedFloor] = useState<number | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals state
  const [isHostelModalOpen, setIsHostelModalOpen] = useState(false);
  const [editingHostel, setEditingHostel] = useState<Hostel | null>(null);

  const [isFloorModalOpen, setIsFloorModalOpen] = useState(false);
  const [newFloorNumber, setNewFloorNumber] = useState<number>(1);

  const [isRoomModalOpen, setIsRoomModalOpen] = useState(false);
  const [editingRoom, setEditingRoom] = useState<HostelRoom | null>(null);

  const [isAllocateModalOpen, setIsAllocateModalOpen] = useState(false);
  const [allocateStudentId, setAllocateStudentId] = useState('');
  const [allocateRoomId, setAllocateRoomId] = useState('');
  const [allocateBedNumber, setAllocateBedNumber] = useState('');
  const [allocateRemarks, setAllocateRemarks] = useState('');

  const [isVacateModalOpen, setIsVacateModalOpen] = useState(false);
  const [vacatingStudent, setVacatingStudent] = useState<{ id: string; name: string; roomNumber: string; bedNumber: string } | null>(null);
  const [vacateRemarks, setVacateRemarks] = useState('Vacated by warden');

  const [isChangeBedModalOpen, setIsChangeBedModalOpen] = useState(false);
  const [changeStudent, setChangeStudent] = useState<{ id: string; name: string; currentRoomNumber: string; currentBedNumber: string } | null>(null);
  const [changeTargetRoomId, setChangeTargetRoomId] = useState('');
  const [changeTargetBedNumber, setChangeTargetBedNumber] = useState('');
  const [changeRemarks, setChangeRemarks] = useState('Room reassignment');

  // Form states for Hostel create/edit
  const [hostelForm, setHostelForm] = useState({
    name: '',
    type: 'BOYS' as 'BOYS' | 'GIRLS',
    wardenName: '',
    wardenPhone: '',
    emergencyPhone: '',
    monthlyFee: 3500,
    messFee: 2500,
    status: 'ACTIVE' as 'ACTIVE' | 'INACTIVE',
    floorsCount: 3,
  });

  // Form states for Room create/edit
  const [roomForm, setRoomForm] = useState({
    hostelId: '',
    floor: 1,
    roomNumber: '',
    roomType: 'Standard 2-Bed Sharing',
    monthlyFee: 3500,
    bedCount: 2,
    bedIdentifiers: 'Bed A, Bed B',
    status: 'AVAILABLE' as 'AVAILABLE' | 'OCCUPIED' | 'FULL' | 'MAINTENANCE' | 'INACTIVE',
  });

  const currentUser = authService.getCurrentUser();
  const canManage = !currentUser || ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'PRINCIPAL', 'HOSTEL_WARDEN'].includes(currentUser.role);

  // Sync data on mount
  const refreshData = async () => {
    setLoading(true);
    try {
      await api.syncHostel();
      setHostels(api.getHostels());
      setRooms(api.getHostelRooms());
      setAllocations(api.getHostelAllocations());
      setStudents(api.getStudents());
    } catch {
      // Ignore network sync error and rely on cache
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refreshData();
  }, []);

  // Update selected hostel if needed
  useEffect(() => {
    if (hostels.length > 0 && (!selectedHostelId || !hostels.some((h) => h.id === selectedHostelId))) {
      setSelectedHostelId(hostels[0].id);
    }
  }, [hostels, selectedHostelId]);

  const activeHostel = hostels.find((h) => h.id === selectedHostelId) || hostels[0];

  // Global & Hostel-specific calculations
  const totalHostels = hostels.length;
  const allFloorsSet = new Set<string>();
  hostels.forEach((h) => {
    (h.floors || [1]).forEach((fl) => allFloorsSet.add(`${h.id}-${fl}`));
  });
  rooms.forEach((r) => allFloorsSet.add(`${r.hostelId}-${r.floor || 1}`));
  const totalFloors = allFloorsSet.size;

  const totalRooms = rooms.length;
  const allBeds = rooms.flatMap((r) => r.beds || []);
  const totalBeds = allBeds.length;
  const occupiedBeds = allBeds.filter((b) => Boolean(b.allocatedStudentId)).length;
  const availableBeds = allBeds.filter((b) => !b.allocatedStudentId && b.status !== 'MAINTENANCE' && b.status !== 'INACTIVE').length;
  const overallOccupancyPct = totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0;

  // Active Hostel rooms and floors
  const activeHostelRooms = rooms.filter((r) => r.hostelId === selectedHostelId);
  const activeHostelFloors = Array.from(
    new Set([
      ...(activeHostel?.floors || []),
      ...activeHostelRooms.map((r) => r.floor || 1),
    ])
  ).sort((a, b) => a - b);

  // Active hostel bed metrics
  const activeHostelBeds = activeHostelRooms.flatMap((r) => r.beds || []);
  const activeHostelTotalBeds = activeHostelBeds.length;
  const activeHostelOccupiedBeds = activeHostelBeds.filter((b) => Boolean(b.allocatedStudentId)).length;
  const activeHostelAvailableBeds = activeHostelBeds.filter(
    (b) => !b.allocatedStudentId && b.status !== 'MAINTENANCE' && b.status !== 'INACTIVE'
  ).length;
  const activeHostelOccupancyPct =
    activeHostelTotalBeds > 0 ? Math.round((activeHostelOccupiedBeds / activeHostelTotalBeds) * 100) : 0;

  // Filtered rooms for the matrix
  const filteredRooms = activeHostelRooms
    .filter((r) => selectedFloor === 'ALL' || r.floor === selectedFloor)
    .filter((r) => {
      if (!searchQuery.trim()) return true;
      const q = searchQuery.toLowerCase();
      const matchRoom = r.roomNumber.toLowerCase().includes(q) || (r.roomType || '').toLowerCase().includes(q);
      const matchBedStudent = r.beds?.some(
        (b) =>
          b.bedNumber.toLowerCase().includes(q) ||
          (b.allocatedStudentName || '').toLowerCase().includes(q) ||
          (b.allocatedAdmissionNo || '').toLowerCase().includes(q)
      );
      return matchRoom || matchBedStudent;
    });

  // Notifications helper
  const showSuccess = (msg: string) => {
    setActionSuccessMsg(msg);
    setActionErrorMsg(null);
    setTimeout(() => setActionSuccessMsg(null), 4000);
  };
  const showError = (msg: string) => {
    setActionErrorMsg(msg);
    setActionSuccessMsg(null);
    setTimeout(() => setActionErrorMsg(null), 5000);
  };

  // Open Create/Edit Hostel Modal
  const handleOpenHostelModal = (hostelToEdit?: Hostel) => {
    if (hostelToEdit) {
      setEditingHostel(hostelToEdit);
      setHostelForm({
        name: hostelToEdit.name,
        type: hostelToEdit.type,
        wardenName: hostelToEdit.wardenName,
        wardenPhone: hostelToEdit.wardenPhone,
        emergencyPhone: hostelToEdit.emergencyPhone || hostelToEdit.wardenPhone,
        monthlyFee: hostelToEdit.monthlyFee || 3500,
        messFee: hostelToEdit.messFee || 2500,
        status: (hostelToEdit.status as 'ACTIVE' | 'INACTIVE') || 'ACTIVE',
        floorsCount: hostelToEdit.floors?.length || 3,
      });
    } else {
      setEditingHostel(null);
      setHostelForm({
        name: '',
        type: 'BOYS',
        wardenName: '',
        wardenPhone: '',
        emergencyPhone: '',
        monthlyFee: 3500,
        messFee: 2500,
        status: 'ACTIVE',
        floorsCount: 3,
      });
    }
    setIsHostelModalOpen(true);
  };

  // Submit Hostel Save
  const handleSaveHostel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hostelForm.name.trim() || !hostelForm.wardenName.trim() || !hostelForm.wardenPhone.trim()) {
      showError('Please fill in Hostel Name, Warden Name and Warden Phone.');
      return;
    }

    try {
      const floors = Array.from({ length: Math.max(1, hostelForm.floorsCount) }, (_, i) => i + 1);
      if (editingHostel) {
        await api.updateHostel(editingHostel.id, {
          name: hostelForm.name.trim(),
          type: hostelForm.type,
          wardenName: hostelForm.wardenName.trim(),
          wardenPhone: hostelForm.wardenPhone.trim(),
          emergencyPhone: hostelForm.emergencyPhone.trim() || hostelForm.wardenPhone.trim(),
          monthlyFee: Number(hostelForm.monthlyFee) || 0,
          messFee: Number(hostelForm.messFee) || 0,
          status: hostelForm.status,
          floors: editingHostel.floors && editingHostel.floors.length >= floors.length ? editingHostel.floors : floors,
        });
        showSuccess(`Hostel ${hostelForm.name} updated successfully.`);
      } else {
        const created = await api.createHostel({
          name: hostelForm.name.trim(),
          type: hostelForm.type,
          wardenName: hostelForm.wardenName.trim(),
          wardenPhone: hostelForm.wardenPhone.trim(),
          emergencyPhone: hostelForm.emergencyPhone.trim() || hostelForm.wardenPhone.trim(),
          monthlyFee: Number(hostelForm.monthlyFee) || 0,
          messFee: Number(hostelForm.messFee) || 0,
          status: hostelForm.status,
          floors,
          totalRooms: 0,
        });
        setSelectedHostelId(created.id);
        showSuccess(`Hostel ${created.name} created successfully.`);
      }
      setIsHostelModalOpen(false);
      await refreshData();
    } catch (err: any) {
      showError(err.message || 'Failed to save hostel.');
    }
  };

  // Delete Hostel
  const handleDeleteHostel = async (h: Hostel) => {
    const hasOccupancy = rooms.some(
      (r) => r.hostelId === h.id && r.beds?.some((b) => Boolean(b.allocatedStudentId))
    );
    if (hasOccupancy) {
      showError(`Cannot delete ${h.name} because it has students residing in allocated beds.`);
      return;
    }
    if (!window.confirm(`Are you sure you want to delete hostel "${h.name}" and all its empty rooms?`)) {
      return;
    }

    try {
      await api.deleteHostel(h.id);
      showSuccess(`Hostel ${h.name} deleted successfully.`);
      await refreshData();
    } catch (err: any) {
      showError(err.message || 'Failed to delete hostel.');
    }
  };

  // Add Floor to Hostel
  const handleAddFloor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeHostel) return;
    try {
      await api.addHostelFloor(activeHostel.id, Number(newFloorNumber));
      showSuccess(`Floor ${newFloorNumber} added to ${activeHostel.name}.`);
      setIsFloorModalOpen(false);
      await refreshData();
    } catch (err: any) {
      showError(err.message || 'Failed to add floor.');
    }
  };

  // Open Room Modal
  const handleOpenRoomModal = (roomToEdit?: HostelRoom) => {
    if (!activeHostel) return;
    if (roomToEdit) {
      setEditingRoom(roomToEdit);
      const bedNames = (roomToEdit.beds || []).map((b) => b.bedNumber).join(', ');
      setRoomForm({
        hostelId: roomToEdit.hostelId,
        floor: roomToEdit.floor || 1,
        roomNumber: roomToEdit.roomNumber,
        roomType: roomToEdit.roomType || 'Standard 2-Bed Sharing',
        monthlyFee: roomToEdit.monthlyFee || activeHostel.monthlyFee || 3500,
        bedCount: (roomToEdit.beds || []).length || roomToEdit.capacity || 2,
        bedIdentifiers: bedNames || 'Bed A, Bed B',
        status: (roomToEdit.status as any) || 'AVAILABLE',
      });
    } else {
      setEditingRoom(null);
      const defaultFloor = selectedFloor === 'ALL' ? (activeHostelFloors[0] || 1) : selectedFloor;
      const countOnFloor = activeHostelRooms.filter((r) => r.floor === defaultFloor).length + 1;
      const suggestedNum = `${defaultFloor}0${countOnFloor}`;
      setRoomForm({
        hostelId: activeHostel.id,
        floor: defaultFloor,
        roomNumber: suggestedNum,
        roomType: 'Standard 2-Bed Sharing',
        monthlyFee: activeHostel.monthlyFee || 3500,
        bedCount: 2,
        bedIdentifiers: 'Bed A, Bed B',
        status: 'AVAILABLE',
      });
    }
    setIsRoomModalOpen(true);
  };

  // Save Room (Create or Edit)
  const handleSaveRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomForm.roomNumber.trim()) {
      showError('Please specify room number.');
      return;
    }

    try {
      const identifiers = roomForm.bedIdentifiers
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const targetBedsCount = Math.max(1, Number(roomForm.bedCount) || 1);
      const finalBedNames: string[] = [];
      for (let i = 0; i < targetBedsCount; i++) {
        if (identifiers[i]) {
          finalBedNames.push(identifiers[i]);
        } else {
          finalBedNames.push(`Bed ${String.fromCharCode(65 + i)}`);
        }
      }

      if (editingRoom) {
        // Preserve existing allocated students on beds
        const existingBeds = editingRoom.beds || [];
        const updatedBeds: HostelBed[] = finalBedNames.map((bedName, idx) => {
          const matched = existingBeds.find((b) => b.bedNumber === bedName) || existingBeds[idx];
          if (matched) {
            return {
              ...matched,
              bedNumber: bedName,
            };
          }
          return {
            bedNumber: bedName,
            status: 'AVAILABLE',
          };
        });

        await api.updateHostelRoom(editingRoom.id, {
          floor: Number(roomForm.floor),
          roomNumber: roomForm.roomNumber.trim(),
          roomType: roomForm.roomType,
          monthlyFee: Number(roomForm.monthlyFee),
          capacity: targetBedsCount,
          capacityBeds: targetBedsCount,
          beds: updatedBeds,
          status: roomForm.status,
        });
        showSuccess(`Room ${roomForm.roomNumber} updated successfully.`);
      } else {
        await api.createHostelRoom({
          hostelId: activeHostel.id,
          hostelName: activeHostel.name,
          floor: Number(roomForm.floor),
          roomNumber: roomForm.roomNumber.trim(),
          roomType: roomForm.roomType,
          monthlyFee: Number(roomForm.monthlyFee),
          capacity: targetBedsCount,
          bedIdentifiers: finalBedNames,
          status: roomForm.status,
        });
        showSuccess(`Room ${roomForm.roomNumber} created with ${finalBedNames.length} beds.`);
      }

      setIsRoomModalOpen(false);
      await refreshData();
    } catch (err: any) {
      showError(err.message || 'Failed to save room.');
    }
  };

  // Add Bed to Room
  const handleAddBedToRoom = async (room: HostelRoom) => {
    const currentBeds = room.beds || [];
    const nextLetter = String.fromCharCode(65 + currentBeds.length);
    const newBedName = `Bed ${nextLetter}`;
    const newBeds: HostelBed[] = [
      ...currentBeds,
      {
        bedNumber: newBedName,
        status: 'AVAILABLE',
      },
    ];

    try {
      await api.updateHostelRoom(room.id, {
        beds: newBeds,
        capacity: newBeds.length,
        capacityBeds: newBeds.length,
      });
      showSuccess(`Added ${newBedName} to Room ${room.roomNumber}.`);
      await refreshData();
    } catch (err: any) {
      showError(err.message || 'Failed to add bed.');
    }
  };

  // Remove Bed from Room (only if empty)
  const handleRemoveBedFromRoom = async (room: HostelRoom, bedNumber: string) => {
    const targetBed = (room.beds || []).find((b) => b.bedNumber === bedNumber);
    if (targetBed?.allocatedStudentId) {
      showError(`Cannot remove ${bedNumber} because it is occupied by ${targetBed.allocatedStudentName}. Vacate student first.`);
      return;
    }

    if (!window.confirm(`Remove ${bedNumber} from Room ${room.roomNumber}?`)) return;

    try {
      const remainingBeds = (room.beds || []).filter((b) => b.bedNumber !== bedNumber);
      await api.updateHostelRoom(room.id, {
        beds: remainingBeds,
        capacity: remainingBeds.length,
        capacityBeds: remainingBeds.length,
      });
      showSuccess(`Removed ${bedNumber} from Room ${room.roomNumber}.`);
      await refreshData();
    } catch (err: any) {
      showError(err.message || 'Failed to remove bed.');
    }
  };

  // Delete Room (only if no students)
  const handleDeleteRoom = async (room: HostelRoom) => {
    const hasOccupants = (room.beds || []).some((b) => Boolean(b.allocatedStudentId));
    if (hasOccupants) {
      showError(`Cannot delete Room ${room.roomNumber} because it has occupied beds.`);
      return;
    }
    if (!window.confirm(`Delete Room ${room.roomNumber} from Floor ${room.floor}?`)) return;

    try {
      await api.deleteHostelRoom(room.id);
      showSuccess(`Room ${room.roomNumber} deleted successfully.`);
      await refreshData();
    } catch (err: any) {
      showError(err.message || 'Failed to delete room.');
    }
  };

  // Open Bed Allocation Modal for a specific room & bed
  const handleOpenAllocateModal = (room?: HostelRoom, bed?: HostelBed) => {
    const nonHostelStudents = students.filter(
      (s) => !s.hostelRequired || !s.hostelRoomId || s.hostelStatus !== 'ACTIVE'
    );
    setAllocateStudentId(nonHostelStudents[0]?.id || students[0]?.id || '');

    if (room && bed) {
      setAllocateRoomId(room.id);
      setAllocateBedNumber(bed.bedNumber);
    } else {
      const availRoom = activeHostelRooms.find((r) =>
        r.beds?.some((b) => !b.allocatedStudentId && b.status !== 'MAINTENANCE' && b.status !== 'INACTIVE')
      );
      setAllocateRoomId(availRoom?.id || activeHostelRooms[0]?.id || '');
      const availBed = availRoom?.beds?.find((b) => !b.allocatedStudentId && b.status !== 'MAINTENANCE' && b.status !== 'INACTIVE');
      setAllocateBedNumber(availBed?.bedNumber || availRoom?.beds?.[0]?.bedNumber || 'Bed A');
    }
    setAllocateRemarks('Direct room allocation');
    setIsAllocateModalOpen(true);
  };

  // Submit Bed Allocation (Anti-Double-Booking Protected)
  const handleAllocateBedSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allocateStudentId || !allocateRoomId || !allocateBedNumber) {
      showError('Please select Student, Room and Bed.');
      return;
    }

    try {
      const result = await api.allocateHostelBed(
        allocateRoomId,
        allocateBedNumber,
        allocateStudentId,
        allocateRemarks
      );
      if (!result.success) {
        showError(result.error || 'Double-booking rejected: Bed is already occupied or unavailable.');
        return;
      }

      showSuccess(`Bed ${allocateBedNumber} successfully allocated to student!`);
      setIsAllocateModalOpen(false);
      await refreshData();
    } catch (err: any) {
      showError(err.message || 'Failed to allocate bed.');
    }
  };

  // Open Vacate Bed Modal
  const handleOpenVacateModal = (bed: HostelBed, room: HostelRoom) => {
    if (!bed.allocatedStudentId) return;
    setVacatingStudent({
      id: bed.allocatedStudentId,
      name: bed.allocatedStudentName || 'Student',
      roomNumber: room.roomNumber,
      bedNumber: bed.bedNumber,
    });
    setVacateRemarks('Term ended / hostel vacated');
    setIsVacateModalOpen(true);
  };

  // Confirm Vacate Bed
  const handleConfirmVacate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vacatingStudent) return;

    try {
      const res = await api.vacateHostelBed(vacatingStudent.id, vacateRemarks);
      if (!res.success) {
        showError(res.error || 'Failed to vacate bed.');
        return;
      }

      showSuccess(`Bed ${vacatingStudent.bedNumber} vacated. Student status updated to Day Scholar.`);
      setIsVacateModalOpen(false);
      setVacatingStudent(null);
      await refreshData();
    } catch (err: any) {
      showError(err.message || 'Failed to vacate bed.');
    }
  };

  // Open Change Bed Modal
  const handleOpenChangeBedModal = (bed: HostelBed, room: HostelRoom) => {
    if (!bed.allocatedStudentId) return;
    setChangeStudent({
      id: bed.allocatedStudentId,
      name: bed.allocatedStudentName || 'Student',
      currentRoomNumber: room.roomNumber,
      currentBedNumber: bed.bedNumber,
    });

    // Find available rooms with free beds
    const availRooms = activeHostelRooms.filter(
      (r) => r.beds?.some((b) => !b.allocatedStudentId && b.status !== 'MAINTENANCE' && b.status !== 'INACTIVE')
    );
    setChangeTargetRoomId(availRooms[0]?.id || '');
    const firstFreeBed = availRooms[0]?.beds?.find((b) => !b.allocatedStudentId && b.status !== 'MAINTENANCE' && b.status !== 'INACTIVE');
    setChangeTargetBedNumber(firstFreeBed?.bedNumber || '');
    setChangeRemarks('Room transfer requested by warden/parent');
    setIsChangeBedModalOpen(true);
  };

  // Confirm Change Bed
  const handleConfirmChangeBed = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!changeStudent || !changeTargetRoomId || !changeTargetBedNumber) {
      showError('Please select target room and target bed.');
      return;
    }

    try {
      const res = await api.changeHostelBed(
        changeStudent.id,
        changeTargetRoomId,
        changeTargetBedNumber,
        changeRemarks
      );
      if (!res.success) {
        showError(res.error || 'Failed to change bed. Target bed might have been booked.');
        return;
      }

      showSuccess(`Transferred ${changeStudent.name} to Bed ${changeTargetBedNumber} successfully!`);
      setIsChangeBedModalOpen(false);
      setChangeStudent(null);
      await refreshData();
    } catch (err: any) {
      showError(err.message || 'Failed to change bed.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Top Banner & Quick Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-5 rounded-xl border border-slate-200 shadow-2xs">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-lg font-bold text-slate-900">Campus Hostel Management</h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-stone-100 text-stone-800">
              {overallOccupancyPct}% Total Occupancy
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Dynamic floor, room and bed-level allocations with multi-level anti-double-booking protection.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={refreshData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer transition-colors"
            title="Refresh database live state"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Sync</span>
          </button>

          {canManage && (
            <>
              <button
                onClick={() => handleOpenHostelModal()}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold shadow-2xs cursor-pointer transition-colors"
              >
                <Plus className="w-3.5 h-3.5 text-stone-700" />
                <span>Add Hostel</span>
              </button>

              {activeHostel && (
                <>
                  <button
                    onClick={() => {
                      setNewFloorNumber((activeHostelFloors[activeHostelFloors.length - 1] || 0) + 1);
                      setIsFloorModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold shadow-2xs cursor-pointer transition-colors"
                  >
                    <Layers className="w-3.5 h-3.5 text-stone-700" />
                    <span>Add Floor</span>
                  </button>

                  <button
                    onClick={() => handleOpenRoomModal()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-semibold shadow-2xs cursor-pointer transition-colors"
                  >
                    <DoorOpen className="w-3.5 h-3.5 text-stone-700" />
                    <span>Add Room</span>
                  </button>
                </>
              )}

              <button
                onClick={() => handleOpenAllocateModal()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-stone-800 hover:bg-stone-900 text-white text-xs font-semibold shadow-2xs cursor-pointer transition-colors"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Allocate Bed</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Notifications */}
      {actionSuccessMsg && (
        <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs flex items-center justify-between shadow-2xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-semibold">{actionSuccessMsg}</span>
          </div>
          <button onClick={() => setActionSuccessMsg(null)} className="text-emerald-700 hover:text-emerald-900">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {actionErrorMsg && (
        <div className="p-3.5 bg-red-50 border border-red-200 text-red-800 rounded-xl text-xs flex items-center justify-between shadow-2xs">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span className="font-semibold">{actionErrorMsg}</span>
          </div>
          <button onClick={() => setActionErrorMsg(null)} className="text-red-700 hover:text-red-900">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* 6. Dynamic Hostel Dashboard Metrics Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
        <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-[10px] font-bold uppercase text-slate-500 block">Total Hostels</span>
          <div className="text-xl font-bold text-slate-900 mt-1">{totalHostels}</div>
          <span className="text-[10px] text-slate-400">Campus buildings</span>
        </div>

        <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-[10px] font-bold uppercase text-slate-500 block">Total Floors</span>
          <div className="text-xl font-bold text-slate-900 mt-1">{totalFloors}</div>
          <span className="text-[10px] text-slate-400">Across all wings</span>
        </div>

        <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-[10px] font-bold uppercase text-slate-500 block">Total Rooms</span>
          <div className="text-xl font-bold text-slate-900 mt-1">{totalRooms}</div>
          <span className="text-[10px] text-slate-400">Configured rooms</span>
        </div>

        <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-[10px] font-bold uppercase text-slate-500 block">Total Beds</span>
          <div className="text-xl font-bold text-slate-900 mt-1">{totalBeds}</div>
          <span className="text-[10px] text-slate-400">Bed capacity</span>
        </div>

        <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-[10px] font-bold uppercase text-indigo-600 block">Occupied Beds</span>
          <div className="text-xl font-bold text-indigo-900 mt-1">{occupiedBeds}</div>
          <span className="text-[10px] text-indigo-600 font-medium">Students residing</span>
        </div>

        <div className="p-4 bg-white rounded-xl border border-slate-200 shadow-2xs">
          <span className="text-[10px] font-bold uppercase text-emerald-600 block">Available Beds</span>
          <div className="text-xl font-bold text-emerald-700 mt-1">{availableBeds}</div>
          <span className="text-[10px] text-emerald-600 font-medium">Ready for allocation</span>
        </div>

        <div className="p-4 bg-stone-900 text-white rounded-xl shadow-2xs">
          <span className="text-[10px] font-bold uppercase text-amber-300 block">Occupancy Rate</span>
          <div className="text-xl font-bold text-white mt-1">{overallOccupancyPct}%</div>
          <div className="w-full bg-stone-700 h-1.5 rounded-full mt-1.5 overflow-hidden">
            <div
              className="bg-amber-400 h-full rounded-full transition-all"
              style={{ width: `${Math.min(100, overallOccupancyPct)}%` }}
            />
          </div>
        </div>
      </div>

      {/* 9. Dynamic Data Only: Empty State if no hostels */}
      {hostels.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-slate-500 space-y-3">
          <Building2 className="w-12 h-12 text-slate-300 mx-auto" />
          <h3 className="font-bold text-slate-800 text-base">No hostel data available</h3>
          <p className="text-xs text-slate-400 max-w-md mx-auto">
            Hostels and residential buildings configured dynamically will appear here. No mock or demo data is hardcoded.
          </p>
          {canManage && (
            <button
              onClick={() => handleOpenHostelModal()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-stone-800 hover:bg-stone-900 text-white text-xs font-semibold shadow-xs cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create First Hostel Building</span>
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Hostel Switcher & Overview Cards */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {hostels.map((h) => {
              const isSelected = h.id === selectedHostelId;
              const hRooms = rooms.filter((r) => r.hostelId === h.id);
              const hBeds = hRooms.flatMap((r) => r.beds || []);
              const hTotalBeds = hBeds.length;
              const hOccBeds = hBeds.filter((b) => Boolean(b.allocatedStudentId)).length;
              const hAvailBeds = hBeds.filter((b) => !b.allocatedStudentId && b.status !== 'MAINTENANCE' && b.status !== 'INACTIVE').length;
              const hPct = hTotalBeds > 0 ? Math.round((hOccBeds / hTotalBeds) * 100) : 0;

              return (
                <div
                  key={h.id}
                  onClick={() => {
                    setSelectedHostelId(h.id);
                    setSelectedFloor('ALL');
                  }}
                  className={`p-5 rounded-xl border cursor-pointer transition-all relative ${
                    isSelected
                      ? 'border-stone-800 bg-stone-50/70 shadow-xs ring-1 ring-stone-800'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <div className="flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-stone-700" />
                        <h3 className="text-sm font-bold text-slate-900">{h.name}</h3>
                      </div>
                      <span className="text-[11px] font-semibold text-stone-600 block mt-0.5">
                        {h.type === 'BOYS' ? 'Boys Residential Block' : 'Girls Residential Block'}
                        {h.status === 'INACTIVE' && ' • (Inactive)'}
                      </span>
                    </div>

                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-stone-200 text-stone-800">
                      {hRooms.length} Rooms
                    </span>
                  </div>

                  {/* Dynamic stats breakdown */}
                  <div className="grid grid-cols-4 gap-2 mt-4 pt-3 border-t border-slate-200 text-center text-xs">
                    <div>
                      <span className="text-[10px] text-slate-400 block">Floors</span>
                      <strong className="text-slate-800">{h.floors?.length || 1}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">Beds</span>
                      <strong className="text-slate-800">{hTotalBeds}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-indigo-600 block">Occupied</span>
                      <strong className="text-indigo-900">{hOccBeds}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-emerald-600 block">Available</span>
                      <strong className="text-emerald-700">{hAvailBeds}</strong>
                    </div>
                  </div>

                  {/* Occupancy bar */}
                  <div className="mt-3">
                    <div className="flex justify-between text-[10px] font-semibold mb-1 text-slate-600">
                      <span>Occupancy</span>
                      <span>{hPct}%</span>
                    </div>
                    <div className="w-full bg-slate-200 h-1.5 rounded-full overflow-hidden">
                      <div
                        className="bg-stone-800 h-full rounded-full transition-all"
                        style={{ width: `${Math.min(100, hPct)}%` }}
                      />
                    </div>
                  </div>

                  <div className="mt-3 pt-2 border-t border-slate-200 text-[11px] space-y-1 text-slate-600">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Chief Warden:</span>
                      <span className="font-semibold text-slate-800">{h.wardenName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Emergency Phone:</span>
                      <span className="font-semibold text-slate-800">{h.emergencyPhone || h.wardenPhone}</span>
                    </div>
                  </div>

                  {/* Actions */}
                  {canManage && (
                    <div className="mt-3 pt-2 border-t border-slate-200 flex justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                      <button
                        onClick={() => handleOpenHostelModal(h)}
                        className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200"
                        title="Edit Hostel"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => handleDeleteHostel(h)}
                        className="p-1 rounded text-red-400 hover:text-red-700 hover:bg-red-50"
                        title="Delete Hostel"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* 2. Floor-wise Room Management & Matrix */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-2xs p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
              <div>
                <h4 className="text-sm font-bold text-slate-900">
                  {activeHostel?.name} — Floor & Room Matrix
                </h4>
                <p className="text-xs text-slate-500 mt-0.5">
                  Occupancy: <strong>{activeHostelOccupiedBeds}</strong> occupied of <strong>{activeHostelTotalBeds}</strong> beds ({activeHostelAvailableBeds} available)
                </p>
              </div>

              {/* Floor Tabs & Search */}
              <div className="flex items-center gap-2 flex-wrap">
                <div className="flex items-center bg-slate-100 rounded-lg p-0.5 text-xs font-semibold text-slate-600">
                  <button
                    onClick={() => setSelectedFloor('ALL')}
                    className={`px-3 py-1.5 rounded-md cursor-pointer transition-colors ${
                      selectedFloor === 'ALL'
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'hover:text-slate-900'
                    }`}
                  >
                    All Floors
                  </button>
                  {activeHostelFloors.map((fl) => (
                    <button
                      key={fl}
                      onClick={() => setSelectedFloor(fl)}
                      className={`px-3 py-1.5 rounded-md cursor-pointer transition-colors ${
                        selectedFloor === fl
                          ? 'bg-white text-slate-900 shadow-2xs'
                          : 'hover:text-slate-900'
                      }`}
                    >
                      Floor {fl}
                    </button>
                  ))}
                </div>

                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search room or student..."
                    className="pl-8 pr-3 py-1.5 text-xs border border-slate-300 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-stone-800 w-44"
                  />
                </div>
              </div>
            </div>

            {/* Floor wise Breakdown Display */}
            {activeHostelFloors
              .filter((fl) => selectedFloor === 'ALL' || fl === selectedFloor)
              .map((floorNum) => {
                const floorRooms = filteredRooms.filter((r) => r.floor === floorNum);
                const floorAllBeds = floorRooms.flatMap((r) => r.beds || []);
                const floorTotalBeds = floorAllBeds.length;
                const floorOccBeds = floorAllBeds.filter((b) => Boolean(b.allocatedStudentId)).length;
                const floorAvailBeds = floorAllBeds.filter((b) => !b.allocatedStudentId && b.status !== 'MAINTENANCE' && b.status !== 'INACTIVE').length;

                return (
                  <div key={floorNum} className="space-y-3 pt-2">
                    <div className="flex items-center justify-between bg-stone-50/80 px-3.5 py-2 rounded-lg border border-stone-200/70">
                      <div className="flex items-center gap-2">
                        <Layers className="w-4 h-4 text-stone-700" />
                        <span className="font-bold text-xs text-stone-900 uppercase tracking-wide">
                          Floor {floorNum}
                        </span>
                        <span className="text-[11px] text-slate-500">
                          ({floorRooms.length} Rooms • {floorOccBeds}/{floorTotalBeds} Beds Occupied • {floorAvailBeds} Free)
                        </span>
                      </div>

                      {canManage && (
                        <button
                          onClick={() => {
                            setRoomForm({
                              hostelId: activeHostel.id,
                              floor: floorNum,
                              roomNumber: `${floorNum}0${floorRooms.length + 1}`,
                              roomType: 'Standard 2-Bed Sharing',
                              monthlyFee: activeHostel.monthlyFee || 3500,
                              bedCount: 2,
                              bedIdentifiers: 'Bed A, Bed B',
                              status: 'AVAILABLE',
                            });
                            setEditingRoom(null);
                            setIsRoomModalOpen(true);
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-stone-700 hover:text-stone-900 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Add Room to Floor {floorNum}</span>
                        </button>
                      )}
                    </div>

                    {floorRooms.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-400 bg-slate-50/40 rounded-lg border border-dashed border-slate-200">
                        No rooms configured on Floor {floorNum}. Click &quot;Add Room&quot; to configure rooms.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                        {floorRooms.map((room) => {
                          const roomBeds = room.beds || [];
                          const cap = roomBeds.length || room.capacity || 2;
                          const occ = roomBeds.filter((b) => Boolean(b.allocatedStudentId)).length;
                          const isFull = occ >= cap;

                          return (
                            <div
                              key={room.id}
                              className="p-4 border border-slate-200 rounded-xl bg-slate-50/60 hover:bg-slate-50 transition-colors space-y-3 relative group"
                            >
                              {/* Room Header */}
                              <div className="flex items-start justify-between">
                                <div>
                                  <div className="flex items-center gap-1.5">
                                    <DoorOpen className="w-4 h-4 text-stone-700" />
                                    <span className="font-bold text-sm text-slate-900">
                                      Room {room.roomNumber}
                                    </span>
                                  </div>
                                  <span className="text-[11px] text-slate-500 block">
                                    {room.roomType || 'Standard'} • Floor {room.floor}
                                  </span>
                                </div>

                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                      room.status === 'MAINTENANCE'
                                        ? 'bg-amber-100 text-amber-800'
                                        : room.status === 'INACTIVE'
                                        ? 'bg-slate-200 text-slate-700'
                                        : isFull
                                        ? 'bg-red-100 text-red-800'
                                        : 'bg-emerald-100 text-emerald-800'
                                    }`}
                                  >
                                    {room.status === 'MAINTENANCE'
                                      ? 'MAINTENANCE'
                                      : room.status === 'INACTIVE'
                                      ? 'INACTIVE'
                                      : isFull
                                      ? 'FULL (0 FREE)'
                                      : `${cap - occ} AVAILABLE`}
                                  </span>

                                  {canManage && (
                                    <div className="flex items-center">
                                      <button
                                        onClick={() => handleOpenRoomModal(room)}
                                        className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200 cursor-pointer"
                                        title="Edit Room"
                                      >
                                        <Edit2 className="w-3 h-3" />
                                      </button>
                                      <button
                                        onClick={() => handleDeleteRoom(room)}
                                        className="p-1 rounded text-red-400 hover:text-red-700 hover:bg-red-50 cursor-pointer"
                                        title="Delete Room"
                                      >
                                        <Trash2 className="w-3 h-3" />
                                      </button>
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center justify-between text-xs text-slate-600 bg-white p-2 rounded-lg border border-slate-200">
                                <span>Monthly Rent: <strong className="text-slate-800">₹{room.monthlyFee || 0}/mo</strong></span>
                                <span>Occupancy: <strong className="text-slate-800">{occ}/{cap} Beds</strong></span>
                              </div>

                              {/* Bed-Level Matrix Display: Floor -> Rooms -> Beds */}
                              <div className="space-y-1.5 pt-1">
                                <div className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-400 tracking-wider">
                                  <span>Beds in Room</span>
                                  {canManage && (
                                    <button
                                      onClick={() => handleAddBedToRoom(room)}
                                      className="text-stone-700 hover:text-stone-900 inline-flex items-center gap-0.5 lowercase font-medium cursor-pointer"
                                      title="Add extra bed"
                                    >
                                      <Plus className="w-2.5 h-2.5" />
                                      <span>add bed</span>
                                    </button>
                                  )}
                                </div>

                                <div className="space-y-1.5">
                                  {roomBeds.map((bed) => {
                                    const isOccupied = Boolean(bed.allocatedStudentId);

                                    return (
                                      <div
                                        key={bed.bedNumber}
                                        className={`p-2 rounded-lg border text-xs flex items-center justify-between transition-colors ${
                                          isOccupied
                                            ? 'bg-white border-indigo-200'
                                            : bed.status === 'MAINTENANCE'
                                            ? 'bg-amber-50/60 border-amber-200 text-amber-800'
                                            : 'bg-white border-emerald-200'
                                        }`}
                                      >
                                        <div className="flex items-center gap-2">
                                          <div
                                            className={`w-7 h-7 rounded flex items-center justify-center shrink-0 ${
                                              isOccupied
                                                ? 'bg-indigo-100 text-indigo-800'
                                                : 'bg-emerald-100 text-emerald-800'
                                            }`}
                                          >
                                            <Bed className="w-3.5 h-3.5" />
                                          </div>
                                          <div>
                                            <div className="flex items-center gap-1.5">
                                              <span className="font-bold text-slate-900 font-mono">
                                                {bed.bedNumber}
                                              </span>
                                              <span
                                                className={`text-[9px] px-1.5 py-0.2 rounded font-bold uppercase ${
                                                  isOccupied
                                                    ? 'bg-indigo-100 text-indigo-800'
                                                    : 'bg-emerald-100 text-emerald-800'
                                                }`}
                                              >
                                                {isOccupied ? 'Occupied' : 'Available'}
                                              </span>
                                            </div>
                                            {isOccupied ? (
                                              <span className="text-[11px] text-slate-600 block mt-0.5">
                                                {bed.allocatedStudentName}{' '}
                                                <span className="text-slate-400">({bed.allocatedAdmissionNo})</span>
                                              </span>
                                            ) : (
                                              <span className="text-[10px] text-emerald-600 block">
                                                Ready for allocation
                                              </span>
                                            )}
                                          </div>
                                        </div>

                                        {/* Bed Actions */}
                                        <div className="flex items-center gap-1">
                                          {isOccupied ? (
                                            canManage && (
                                              <>
                                                <button
                                                  onClick={() => handleOpenChangeBedModal(bed, room)}
                                                  className="p-1 rounded text-blue-600 hover:bg-blue-50 cursor-pointer"
                                                  title="Change Bed"
                                                >
                                                  <ArrowRightLeft className="w-3.5 h-3.5" />
                                                </button>
                                                <button
                                                  onClick={() => handleOpenVacateModal(bed, room)}
                                                  className="p-1 rounded text-red-600 hover:bg-red-50 cursor-pointer"
                                                  title="Vacate Bed"
                                                >
                                                  <LogOut className="w-3.5 h-3.5" />
                                                </button>
                                              </>
                                            )
                                          ) : (
                                            canManage && (
                                              <>
                                                <button
                                                  onClick={() => handleOpenAllocateModal(room, bed)}
                                                  className="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[10px] font-semibold cursor-pointer shadow-2xs"
                                                >
                                                  Allocate
                                                </button>
                                                {roomBeds.length > 1 && (
                                                  <button
                                                    onClick={() => handleRemoveBedFromRoom(room, bed.bedNumber)}
                                                    className="p-1 rounded text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                                                    title="Remove Bed"
                                                  >
                                                    <X className="w-3 h-3" />
                                                  </button>
                                                )}
                                              </>
                                            )
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
          </div>
        </>
      )}

      {/* MODAL 1: Create / Edit Hostel */}
      {isHostelModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg p-6 space-y-4">
            <div className="flex items-start justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">
                {editingHostel ? 'Edit Campus Hostel' : 'Create New Campus Hostel'}
              </h3>
              <button
                onClick={() => setIsHostelModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveHostel} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Hostel Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={hostelForm.name}
                    onChange={(e) => setHostelForm({ ...hostelForm, name: e.target.value })}
                    placeholder="e.g. Gargi Girls Hostel, Vivekananda Boys Hostel"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-stone-800"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Hostel Type</label>
                  <select
                    value={hostelForm.type}
                    onChange={(e) => setHostelForm({ ...hostelForm, type: e.target.value as 'BOYS' | 'GIRLS' })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-stone-800"
                  >
                    <option value="BOYS">Boys Residential Block</option>
                    <option value="GIRLS">Girls Residential Block</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={hostelForm.status}
                    onChange={(e) => setHostelForm({ ...hostelForm, status: e.target.value as 'ACTIVE' | 'INACTIVE' })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-stone-800"
                  >
                    <option value="ACTIVE">Active & Operational</option>
                    <option value="INACTIVE">Inactive / Renovation</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Chief Warden Name <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={hostelForm.wardenName}
                    onChange={(e) => setHostelForm({ ...hostelForm, wardenName: e.target.value })}
                    placeholder="e.g. Smt. Sunita Mishra"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-stone-800"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Warden Phone <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={hostelForm.wardenPhone}
                    onChange={(e) => setHostelForm({ ...hostelForm, wardenPhone: e.target.value })}
                    placeholder="e.g. 98765 43210"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-stone-800"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Emergency Phone</label>
                  <input
                    type="text"
                    value={hostelForm.emergencyPhone}
                    onChange={(e) => setHostelForm({ ...hostelForm, emergencyPhone: e.target.value })}
                    placeholder="e.g. 06222-220011 / 94310 00000"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-stone-800"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Number of Floors</label>
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={hostelForm.floorsCount}
                    onChange={(e) => setHostelForm({ ...hostelForm, floorsCount: parseInt(e.target.value, 10) || 1 })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-stone-800"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Default Monthly Rent (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    value={hostelForm.monthlyFee}
                    onChange={(e) => setHostelForm({ ...hostelForm, monthlyFee: Number(e.target.value) || 0 })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-stone-800"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Monthly Mess Fee (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    value={hostelForm.messFee}
                    onChange={(e) => setHostelForm({ ...hostelForm, messFee: Number(e.target.value) || 0 })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-stone-800"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsHostelModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-stone-800 hover:bg-stone-900 text-white rounded-lg font-semibold shadow-xs cursor-pointer"
                >
                  {editingHostel ? 'Save Changes' : 'Create Hostel'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: Add Floor */}
      {isFloorModalOpen && activeHostel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-sm p-6 space-y-4">
            <div className="flex items-start justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">Add Floor to {activeHostel.name}</h3>
              <button
                onClick={() => setIsFloorModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAddFloor} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Floor Number</label>
                <input
                  type="number"
                  min="1"
                  max="20"
                  value={newFloorNumber}
                  onChange={(e) => setNewFloorNumber(parseInt(e.target.value, 10) || 1)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-stone-800"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsFloorModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-stone-800 hover:bg-stone-900 text-white rounded-lg font-semibold shadow-xs cursor-pointer"
                >
                  Add Floor
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 3: Create / Edit Room */}
      {isRoomModalOpen && activeHostel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <div className="flex items-start justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">
                {editingRoom ? `Edit Room ${editingRoom.roomNumber}` : `Add Room to ${activeHostel.name}`}
              </h3>
              <button
                onClick={() => setIsRoomModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleSaveRoom} className="space-y-3.5 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Target Floor</label>
                  <select
                    value={roomForm.floor}
                    onChange={(e) => setRoomForm({ ...roomForm, floor: parseInt(e.target.value, 10) || 1 })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-stone-800"
                  >
                    {activeHostelFloors.map((fl) => (
                      <option key={fl} value={fl}>
                        Floor {fl}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Room Number</label>
                  <input
                    type="text"
                    required
                    value={roomForm.roomNumber}
                    onChange={(e) => setRoomForm({ ...roomForm, roomNumber: e.target.value })}
                    placeholder="e.g. 201, 202"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-stone-800"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Room Type</label>
                  <input
                    type="text"
                    value={roomForm.roomType}
                    onChange={(e) => setRoomForm({ ...roomForm, roomType: e.target.value })}
                    placeholder="e.g. Standard 2-Bed, Deluxe AC"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-stone-800"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Monthly Rent (₹)</label>
                  <input
                    type="number"
                    min="0"
                    step="100"
                    value={roomForm.monthlyFee}
                    onChange={(e) => setRoomForm({ ...roomForm, monthlyFee: Number(e.target.value) || 0 })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-stone-800"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Number of Beds</label>
                  <input
                    type="number"
                    min="1"
                    max="8"
                    value={roomForm.bedCount}
                    onChange={(e) => {
                      const count = parseInt(e.target.value, 10) || 1;
                      const identifiers = Array.from({ length: count }, (_, i) => `Bed ${String.fromCharCode(65 + i)}`).join(', ');
                      setRoomForm({ ...roomForm, bedCount: count, bedIdentifiers: identifiers });
                    }}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-stone-800"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Room Status</label>
                  <select
                    value={roomForm.status}
                    onChange={(e) => setRoomForm({ ...roomForm, status: e.target.value as any })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-stone-800"
                  >
                    <option value="AVAILABLE">Available</option>
                    <option value="MAINTENANCE">Under Maintenance</option>
                    <option value="INACTIVE">Inactive</option>
                  </select>
                </div>

                <div className="col-span-2">
                  <label className="block font-semibold text-slate-700 mb-1">
                    Bed Identifiers (comma-separated: A, B, C...)
                  </label>
                  <input
                    type="text"
                    value={roomForm.bedIdentifiers}
                    onChange={(e) => setRoomForm({ ...roomForm, bedIdentifiers: e.target.value })}
                    placeholder="Bed A, Bed B, Bed C"
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-stone-800"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsRoomModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-stone-800 hover:bg-stone-900 text-white rounded-lg font-semibold shadow-xs cursor-pointer"
                >
                  {editingRoom ? 'Update Room' : 'Add Room'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 4: Allocate Bed Modal */}
      {isAllocateModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <div className="flex items-start justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900">Allocate Hostel Bed</h3>
              <button
                onClick={() => setIsAllocateModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleAllocateBedSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Select Student</label>
                <select
                  value={allocateStudentId}
                  onChange={(e) => setAllocateStudentId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-stone-800 font-medium"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.admissionNumber} • {s.className}-{s.section}){' '}
                      {s.hostelRequired && s.hostelRoomId ? '• [Already in Hostel]' : '• [Day Scholar]'}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">
                  Target Room (Available Rooms with Free Beds)
                </label>
                <select
                  value={allocateRoomId}
                  onChange={(e) => {
                    const rId = e.target.value;
                    setAllocateRoomId(rId);
                    const targetRoom = activeHostelRooms.find((r) => r.id === rId);
                    const firstFree = targetRoom?.beds?.find((b) => !b.allocatedStudentId && b.status !== 'MAINTENANCE' && b.status !== 'INACTIVE');
                    setAllocateBedNumber(firstFree?.bedNumber || targetRoom?.beds?.[0]?.bedNumber || 'Bed A');
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-stone-800 font-medium"
                >
                  {activeHostelRooms
                    .filter((r) => r.beds?.some((b) => !b.allocatedStudentId && b.status !== 'MAINTENANCE' && b.status !== 'INACTIVE'))
                    .map((r) => {
                      const freeCount = (r.beds || []).filter((b) => !b.allocatedStudentId && b.status !== 'MAINTENANCE' && b.status !== 'INACTIVE').length;
                      return (
                        <option key={r.id} value={r.id}>
                          Room {r.roomNumber} (Floor {r.floor} • {r.roomType || 'Standard'} • {freeCount} free beds)
                        </option>
                      );
                    })}
                </select>
              </div>

              {(() => {
                const targetRoom = activeHostelRooms.find((r) => r.id === allocateRoomId);
                const freeBeds = (targetRoom?.beds || []).filter(
                  (b) => !b.allocatedStudentId && b.status !== 'MAINTENANCE' && b.status !== 'INACTIVE'
                );

                return (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">
                      Available Bed Identifier
                    </label>
                    {freeBeds.length === 0 ? (
                      <p className="text-red-600 font-semibold py-1">No free beds available in this room.</p>
                    ) : (
                      <select
                        value={allocateBedNumber}
                        onChange={(e) => setAllocateBedNumber(e.target.value)}
                        className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-stone-800 font-mono font-medium"
                      >
                        {freeBeds.map((b) => (
                          <option key={b.bedNumber} value={b.bedNumber}>
                            {b.bedNumber} (Available)
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                );
              })()}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Allocation Remarks</label>
                <input
                  type="text"
                  value={allocateRemarks}
                  onChange={(e) => setAllocateRemarks(e.target.value)}
                  placeholder="e.g. Regular academic year allotment"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-stone-800"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsAllocateModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-stone-800 hover:bg-stone-900 text-white rounded-lg font-semibold shadow-xs cursor-pointer"
                >
                  Allocate Bed
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 5: Vacate Bed Modal */}
      {isVacateModalOpen && vacatingStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-sm p-6 space-y-4">
            <div className="flex items-start justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-red-900 flex items-center gap-1.5">
                <LogOut className="w-4 h-4 text-red-600" />
                Vacate Hostel Bed
              </h3>
              <button
                onClick={() => setIsVacateModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <p className="text-xs text-slate-600">
              Are you sure you want to vacate{' '}
              <strong className="text-slate-900">{vacatingStudent.name}</strong> from{' '}
              <strong className="text-slate-900">
                Room {vacatingStudent.roomNumber} ({vacatingStudent.bedNumber})
              </strong>
              ? The bed will immediately become available for new allocation.
            </p>

            <form onSubmit={handleConfirmVacate} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Vacate Reason / Remarks</label>
                <input
                  type="text"
                  value={vacateRemarks}
                  onChange={(e) => setVacateRemarks(e.target.value)}
                  placeholder="e.g. Relocation, finished session, graduated"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-red-600"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsVacateModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-red-600 hover:bg-red-700 text-white rounded-lg font-semibold shadow-xs cursor-pointer"
                >
                  Confirm Vacate Bed
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 6: Change Bed Modal */}
      {isChangeBedModalOpen && changeStudent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <div className="flex items-start justify-between pb-3 border-b border-slate-200">
              <h3 className="text-base font-bold text-slate-900 flex items-center gap-1.5">
                <ArrowRightLeft className="w-4 h-4 text-blue-600" />
                Change Student Bed
              </h3>
              <button
                onClick={() => setIsChangeBedModalOpen(false)}
                className="text-slate-400 hover:text-slate-600 font-bold"
              >
                ✕
              </button>
            </div>

            <div className="p-3 bg-blue-50/70 border border-blue-200 rounded-lg text-xs space-y-1">
              <div className="font-semibold text-blue-900">
                Student: <span>{changeStudent.name}</span>
              </div>
              <div className="text-blue-800">
                Current Bed: Room {changeStudent.currentRoomNumber} • {changeStudent.currentBedNumber}
              </div>
            </div>

            <form onSubmit={handleConfirmChangeBed} className="space-y-3.5 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Target Room</label>
                <select
                  value={changeTargetRoomId}
                  onChange={(e) => {
                    const rId = e.target.value;
                    setChangeTargetRoomId(rId);
                    const targetRoom = activeHostelRooms.find((r) => r.id === rId);
                    const firstFree = targetRoom?.beds?.find((b) => !b.allocatedStudentId && b.status !== 'MAINTENANCE' && b.status !== 'INACTIVE');
                    setChangeTargetBedNumber(firstFree?.bedNumber || targetRoom?.beds?.[0]?.bedNumber || 'Bed A');
                  }}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-blue-600 font-medium"
                >
                  {activeHostelRooms
                    .filter((r) => r.beds?.some((b) => !b.allocatedStudentId && b.status !== 'MAINTENANCE' && b.status !== 'INACTIVE'))
                    .map((r) => {
                      const freeCount = (r.beds || []).filter((b) => !b.allocatedStudentId && b.status !== 'MAINTENANCE' && b.status !== 'INACTIVE').length;
                      return (
                        <option key={r.id} value={r.id}>
                          Room {r.roomNumber} (Floor {r.floor} • {r.roomType || 'Standard'} • {freeCount} free beds)
                        </option>
                      );
                    })}
                </select>
              </div>

              {(() => {
                const targetRoom = activeHostelRooms.find((r) => r.id === changeTargetRoomId);
                const freeBeds = (targetRoom?.beds || []).filter(
                  (b) => !b.allocatedStudentId && b.status !== 'MAINTENANCE' && b.status !== 'INACTIVE'
                );

                return (
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Target Bed</label>
                    <select
                      value={changeTargetBedNumber}
                      onChange={(e) => setChangeTargetBedNumber(e.target.value)}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-blue-600 font-mono font-medium"
                    >
                      {freeBeds.map((b) => (
                        <option key={b.bedNumber} value={b.bedNumber}>
                          {b.bedNumber} (Available)
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })()}

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Transfer Remarks</label>
                <input
                  type="text"
                  value={changeRemarks}
                  onChange={(e) => setChangeRemarks(e.target.value)}
                  placeholder="e.g. Relocated to floor 2"
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-blue-600"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsChangeBedModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold shadow-xs cursor-pointer"
                >
                  Confirm Transfer
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
