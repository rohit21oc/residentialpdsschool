import React, { useState } from 'react';
import {
  AlertCircle,
  Bed,
  Building2,
  CheckCircle2,
  Filter,
  PlusCircle,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { Hostel, HostelRoom, Student } from '../../types';
import { api } from '../../services/api';

export const HostelView: React.FC = () => {
  const [hostels, setHostels] = useState<Hostel[]>(() => api.getHostels());
  const [rooms, setRooms] = useState<HostelRoom[]>(() => api.getHostelRooms());
  const students = api.getStudents();

  const [selectedHostelId, setSelectedHostelId] = useState<string>(() => hostels[0]?.id || '');
  const [isAllocateModalOpen, setIsAllocateModalOpen] = useState(false);
  const [allocateStudentId, setAllocateStudentId] = useState(students[0]?.id || '');
  const [allocateRoomId, setAllocateRoomId] = useState(rooms[0]?.id || '');
  const [allocateBedNumber, setAllocateBedNumber] = useState('Bed A');
  const [allocateError, setAllocateError] = useState<string | null>(null);

  const activeHostel = hostels.find((h) => h.id === selectedHostelId) || hostels[0];
  const hostelRooms = rooms.filter((r) => r.hostelId === selectedHostelId);

  const getRoomCapacity = (r: HostelRoom) => r.capacity ?? r.capacityBeds ?? 3;
  const getRoomOccupied = (r: HostelRoom) =>
    r.occupiedBeds ?? r.beds?.filter((b) => b.allocatedStudentId).length ?? 0;

  const totalBeds = hostelRooms.reduce((sum, r) => sum + getRoomCapacity(r), 0);
  const occupiedBeds = hostelRooms.reduce((sum, r) => sum + getRoomOccupied(r), 0);
  const occupancyRate = totalBeds > 0 ? ((occupiedBeds / totalBeds) * 100).toFixed(0) : '0';

  const handleAllocateBed = (e: React.FormEvent) => {
    e.preventDefault();
    const st = students.find((s) => s.id === allocateStudentId);
    if (!st) return;

    // Check if bed is already taken in this room
    const targetRoom = rooms.find((r) => r.id === allocateRoomId);
    if (targetRoom && getRoomOccupied(targetRoom) >= getRoomCapacity(targetRoom)) {
      setAllocateError(`Room ${targetRoom.roomNumber} has reached maximum capacity.`);
      return;
    }

    // Allocate student
    api.allocateHostelBed(st.id, allocateRoomId, allocateBedNumber);
    setRooms(api.getHostelRooms());
    setIsAllocateModalOpen(false);
    setAllocateError(null);
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-slate-900">Campus Hostel Management</h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-stone-100 text-stone-800">
              {occupancyRate}% Occupancy
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage residential buildings, room allocations, bed-level anti-double-booking safeguards, and mess facilities.
          </p>
        </div>

        <button
          onClick={() => {
            setAllocateError(null);
            setIsAllocateModalOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-stone-800 hover:bg-stone-900 text-white text-xs font-semibold shadow-xs transition-colors"
        >
          <PlusCircle className="w-3.5 h-3.5" />
          <span>Allocate Bed to Student</span>
        </button>
      </div>

      {/* Hostel Selector */}
      {hostels.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-slate-500 space-y-2">
          <Building2 className="w-10 h-10 text-slate-300 mx-auto" />
          <p className="font-bold text-slate-700 text-sm">No hostels or residential buildings available</p>
          <p className="text-xs text-slate-400">Hostel buildings configured in the database will appear here.</p>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {hostels.map((h) => {
              const isSelected = h.id === selectedHostelId;
              return (
                <div
                  key={h.id}
                  onClick={() => setSelectedHostelId(h.id)}
                  className={`p-5 rounded-xl border cursor-pointer transition-all ${
                    isSelected
                      ? 'border-stone-800 bg-stone-50/60 shadow-xs ring-1 ring-stone-800'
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
                      </span>
                    </div>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-stone-200 text-stone-800">
                      {h.totalRooms} Rooms
                    </span>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-200 text-xs space-y-1 text-slate-600">
                    <div className="flex justify-between">
                      <span className="text-slate-400">Chief Warden:</span>
                      <span className="font-semibold text-slate-800">{h.wardenName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-400">Emergency Phone:</span>
                      <span className="font-semibold text-slate-800">{h.wardenPhone}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Room Grid */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-slate-200">
              <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                {activeHostel?.name || 'Hostel'} — Room & Bed Matrix
              </h4>
              <span className="text-xs text-slate-500">
                {occupiedBeds} of {totalBeds} Beds Occupied
              </span>
            </div>

            {hostelRooms.length === 0 ? (
              <div className="py-12 text-center text-slate-500 text-xs">
                No rooms configured for this hostel block.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {hostelRooms.map((room) => {
                  const cap = getRoomCapacity(room);
                  const occ = getRoomOccupied(room);
                  const isFull = occ >= cap;

                  return (
                    <div
                      key={room.id}
                      className="p-4 border border-slate-200 rounded-xl bg-slate-50/70 space-y-3"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <span className="font-bold text-sm text-slate-900">
                            Room {room.roomNumber}
                          </span>
                          <span className="text-[11px] text-slate-500 block">Floor {room.floor}</span>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            isFull ? 'bg-red-100 text-red-800' : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          {isFull ? 'FULL' : `${cap - occ} AVAILABLE`}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-xs text-slate-600">
                        <span>Type: <strong className="text-slate-800">{room.roomType || 'Standard Non-AC'}</strong></span>
                        <span>Rent: <strong className="text-slate-800">₹{room.monthlyFee || 0}/mo</strong></span>
                      </div>

                      {/* Visual Bed Slot Representation */}
                      <div className="pt-2 border-t border-slate-200 grid grid-cols-3 gap-1.5 text-center text-[10px]">
                        {Array.from({ length: cap }).map((_, idx) => {
                          const bedLetter = String.fromCharCode(65 + idx); // A, B, C
                          const isBedOccupied = idx < occ;

                          return (
                            <div
                              key={idx}
                              className={`p-2 rounded border font-semibold ${
                                isBedOccupied
                                  ? 'bg-stone-200 border-stone-300 text-stone-800'
                                  : 'bg-white border-emerald-300 text-emerald-700'
                              }`}
                            >
                              <Bed className="w-3.5 h-3.5 mx-auto mb-0.5" />
                              <span>Bed {bedLetter}</span>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </>
      )}

      {/* Bed Allocation Modal */}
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

            {allocateError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-800 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-red-600 flex-shrink-0" />
                <span>{allocateError}</span>
              </div>
            )}

            <form onSubmit={handleAllocateBed} className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Select Student</label>
                <select
                  value={allocateStudentId}
                  onChange={(e) => setAllocateStudentId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.className}-{s.section})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Target Room</label>
                <select
                  value={allocateRoomId}
                  onChange={(e) => setAllocateRoomId(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                >
                  {hostelRooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      Room {r.roomNumber} ({r.roomType || 'Standard'} • {getRoomCapacity(r) - getRoomOccupied(r)} slots left)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Bed Identifier</label>
                <select
                  value={allocateBedNumber}
                  onChange={(e) => setAllocateBedNumber(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:ring-1 focus:ring-blue-600 focus:outline-hidden"
                >
                  <option value="Bed A">Bed A</option>
                  <option value="Bed B">Bed B</option>
                  <option value="Bed C">Bed C</option>
                </select>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsAllocateModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 bg-stone-800 hover:bg-stone-900 text-white rounded-lg font-semibold shadow-xs"
                >
                  Allocate Bed
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
