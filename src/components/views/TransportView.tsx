import React, { useState, useEffect, useMemo } from 'react';
import {
  AlertTriangle,
  Bus,
  CheckCircle2,
  Clock,
  Edit2,
  FileCheck,
  MapPin,
  Phone,
  PlusCircle,
  ShieldCheck,
  Trash2,
  Users,
  X,
  Loader2,
  ArrowUp,
  ArrowDown,
  Compass,
  FileText,
  AlertCircle,
  Search,
  UserPlus,
} from 'lucide-react';
import { RouteStop, TransportDashboardStats, TransportRoute, TransportVehicle } from '../../types';
import { api } from '../../services/api';

const getExpiryStatus = (dateStr?: string): { label: string; badge: string; isExpired: boolean; isSoon: boolean } => {
  if (!dateStr || !dateStr.trim()) {
    return { label: 'Not Recorded', badge: 'bg-slate-100 text-slate-500 border-slate-200', isExpired: false, isSoon: false };
  }
  const expiry = new Date(dateStr);
  if (isNaN(expiry.getTime())) {
    return { label: dateStr, badge: 'bg-slate-100 text-slate-600 border-slate-200', isExpired: false, isSoon: false };
  }
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.ceil((expiry.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) {
    return { label: `Expired (${dateStr})`, badge: 'bg-red-50 text-red-700 border-red-200 font-bold', isExpired: true, isSoon: false };
  }
  if (diffDays <= 30) {
    return { label: `Expiring Soon (${diffDays}d)`, badge: 'bg-amber-50 text-amber-800 border-amber-200 font-semibold', isExpired: false, isSoon: true };
  }
  return { label: `Valid (${dateStr})`, badge: 'bg-emerald-50 text-emerald-800 border-emerald-200 font-medium', isExpired: false, isSoon: false };
};

export const TransportView: React.FC = () => {
  const [vehicles, setVehicles] = useState<TransportVehicle[]>(() => api.getVehicles());
  const [routes, setRoutes] = useState<TransportRoute[]>(() => api.getRoutes());
  const [students, setStudents] = useState(() => api.getStudents());
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<'ROUTES' | 'FLEET'>('ROUTES');
  const [selectedRouteId, setSelectedRouteId] = useState<string>(() => routes[0]?.id || '');

  // Modals state
  const [isVehicleModalOpen, setIsVehicleModalOpen] = useState<boolean>(false);
  const [editingVehicle, setEditingVehicle] = useState<TransportVehicle | null>(null);

  const [isRouteModalOpen, setIsRouteModalOpen] = useState<boolean>(false);
  const [editingRoute, setEditingRoute] = useState<TransportRoute | null>(null);

  const [isStopModalOpen, setIsStopModalOpen] = useState<boolean>(false);
  const [editingStop, setEditingStop] = useState<RouteStop | null>(null);

  const [deleteConfirm, setDeleteConfirm] = useState<{
    type: 'VEHICLE' | 'ROUTE' | 'STOP';
    id: string;
    subId?: string;
    title: string;
  } | null>(null);

  // Student Allocation State
  const [isAllocateModalOpen, setIsAllocateModalOpen] = useState<boolean>(false);
  const [allocStudentId, setAllocStudentId] = useState<string>('');
  const [allocStopId, setAllocStopId] = useState<string>('');
  const [allocSearchQuery, setAllocSearchQuery] = useState<string>('');
  const [isAllocating, setIsAllocating] = useState<boolean>(false);
  const [deallocConfirm, setDeallocConfirm] = useState<{ studentId: string; studentName: string } | null>(null);

  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);

  // Vehicle Form State
  const [vehicleForm, setVehicleForm] = useState({
    vehicleNumber: '',
    busName: '',
    busCode: '',
    model: '',
    vehicleType: 'BUS',
    capacity: 40,
    driverName: '',
    driverPhone: '',
    conductorName: '',
    helperPhone: '',
    permitDetails: '',
    rcNumber: '',
    fitnessExpiry: '',
    insuranceExpiry: '',
    permitExpiry: '',
    pollutionExpiry: '',
    status: 'ACTIVE' as 'ACTIVE' | 'MAINTENANCE' | 'INACTIVE',
    gpsDeviceId: '',
  });

  // Route Form State
  const [routeForm, setRouteForm] = useState({
    routeName: '',
    routeNumber: '',
    startPoint: 'Sheohar Zero Mile',
    endPoint: 'BRC School Campus',
    vehicleId: '',
    status: 'ACTIVE' as 'ACTIVE' | 'INACTIVE',
  });

  // Stop Form State
  const [stopForm, setStopForm] = useState({
    stopName: '',
    landmark: '',
    pickupTime: '07:15 AM',
    dropTime: '02:15 PM',
    monthlyFare: 800,
    stopOrder: 1,
    status: 'ACTIVE' as 'ACTIVE' | 'INACTIVE',
  });

  const currentUser = api.getCurrentUser();
  const canManage = ['SUPER_ADMIN', 'SCHOOL_ADMIN', 'ADMIN', 'TRANSPORT_MANAGER', 'PRINCIPAL', 'VICE_PRINCIPAL'].includes(
    currentUser?.role || ''
  );

  const loadTransportData = async () => {
    setIsLoading(true);
    try {
      const data = await api.fetchTransport();
      if (Array.isArray(data.vehicles)) setVehicles(data.vehicles);
      if (Array.isArray(data.routes)) setRoutes(data.routes);
      setStudents(api.getStudents());
    } catch (err: any) {
      console.warn('Failed to load transport data:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadTransportData();
  }, []);

  // Selected route resolution
  const selectedRoute = useMemo(() => {
    return routes.find((r) => r.id === selectedRouteId) || routes[0] || null;
  }, [routes, selectedRouteId]);

  // Route assigned vehicle resolution
  const assignedVehicle = useMemo(() => {
    if (!selectedRoute) return null;
    return vehicles.find((v) => v.id === selectedRoute.vehicleId || v.vehicleNumber === selectedRoute.vehicleNumber) || null;
  }, [selectedRoute, vehicles]);

  // Students allocated to selected route
  const allocatedStudents = useMemo(() => {
    if (!selectedRoute) return [];
    return students.filter(
      (s) => s.status === 'ACTIVE' && s.transportRequired && (s.transportRouteId === selectedRoute.id || s.transportRouteId === selectedRoute.routeName)
    );
  }, [students, selectedRoute]);

  const isBusFull = assignedVehicle ? allocatedStudents.length >= assignedVehicle.capacity : false;

  // Dynamic Dashboard Stats calculated from live MongoDB data
  const stats: TransportDashboardStats = useMemo(() => {
    const activeVehicles = vehicles.filter((v) => v.status === 'ACTIVE');
    const activeRoutesList = routes.filter((r) => (r.status || 'ACTIVE') === 'ACTIVE');
    let totalStopsCount = 0;
    activeRoutesList.forEach((r) => {
      totalStopsCount += (r.stops || []).filter((s) => s.status !== 'INACTIVE' && s.active !== false).length;
    });

    const studentsUsingTransport = students.filter(
      (s) => s.status === 'ACTIVE' && s.transportRequired
    ).length;

    const totalCapacity = activeVehicles.reduce((acc, v) => acc + (Number(v.capacity) || 0), 0);
    const availableCapacity = Math.max(0, totalCapacity - studentsUsingTransport);

    return {
      activeBuses: activeVehicles.length,
      activeRoutes: activeRoutesList.length,
      totalStops: totalStopsCount,
      studentsUsingTransport,
      availableCapacity,
      totalCapacity,
      totalVehicles: vehicles.length,
      totalRoutes: routes.length,
    };
  }, [vehicles, routes, students]);

  const showNotification = (msg: string, isErr = false) => {
    if (isErr) {
      setActionError(msg);
      setTimeout(() => setActionError(null), 4000);
    } else {
      setActionSuccess(msg);
      setTimeout(() => setActionSuccess(null), 3500);
    }
  };

  // --- Vehicle Handlers ---
  const handleOpenAddVehicle = () => {
    setEditingVehicle(null);
    setVehicleForm({
      vehicleNumber: '',
      busName: '',
      busCode: '',
      model: '',
      vehicleType: 'BUS',
      capacity: 40,
      driverName: '',
      driverPhone: '',
      conductorName: '',
      helperPhone: '',
      permitDetails: '',
      rcNumber: '',
      fitnessExpiry: '',
      insuranceExpiry: '',
      permitExpiry: '',
      pollutionExpiry: '',
      status: 'ACTIVE',
      gpsDeviceId: '',
    });
    setIsVehicleModalOpen(true);
  };

  const handleOpenEditVehicle = (v: TransportVehicle) => {
    setEditingVehicle(v);
    setVehicleForm({
      vehicleNumber: v.vehicleNumber || v.registrationNumber || '',
      busName: v.busName || '',
      busCode: v.busCode || '',
      model: v.model || '',
      vehicleType: v.vehicleType || 'BUS',
      capacity: v.capacity || 40,
      driverName: v.driverName || '',
      driverPhone: v.driverPhone || v.driverContact || '',
      conductorName: v.conductorName || v.helperName || '',
      helperPhone: v.helperPhone || '',
      permitDetails: v.permitDetails || '',
      rcNumber: v.rcNumber || '',
      fitnessExpiry: v.fitnessExpiry || '',
      insuranceExpiry: v.insuranceExpiry || '',
      permitExpiry: v.permitExpiry || '',
      pollutionExpiry: v.pollutionExpiry || '',
      status: v.status || 'ACTIVE',
      gpsDeviceId: v.gpsDeviceId || '',
    });
    setIsVehicleModalOpen(true);
  };

  const handleSaveVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!vehicleForm.vehicleNumber.trim()) {
      showNotification('Vehicle registration number is required.', true);
      return;
    }
    if (!vehicleForm.driverName.trim()) {
      showNotification('Driver name is required.', true);
      return;
    }
    if (!vehicleForm.driverPhone.trim()) {
      showNotification('Driver contact phone is required.', true);
      return;
    }

    setIsSubmitting(true);
    try {
      if (editingVehicle) {
        const updated = await api.updateVehicle(editingVehicle.id, vehicleForm);
        setVehicles((prev) => prev.map((v) => (v.id === updated.id ? updated : v)));
        showNotification(`Vehicle ${updated.vehicleNumber} updated successfully.`);
      } else {
        const created = await api.createVehicle(vehicleForm);
        setVehicles((prev) => [created, ...prev]);
        showNotification(`Vehicle ${created.vehicleNumber} added to fleet.`);
      }
      setIsVehicleModalOpen(false);
      await loadTransportData();
    } catch (err: any) {
      showNotification(err.message || 'Error saving vehicle', true);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteVehicle = async (id: string) => {
    setIsSubmitting(true);
    try {
      await api.deleteVehicle(id);
      setVehicles((prev) => prev.filter((v) => v.id !== id));
      showNotification('Vehicle deleted from fleet.');
      setDeleteConfirm(null);
      await loadTransportData();
    } catch (err: any) {
      showNotification(err.message || 'Error deleting vehicle', true);
    } finally {
      setIsSubmitting(false);
    }
  };

  // --- Route Handlers ---
  const handleOpenAddRoute = () => {
    setEditingRoute(null);
    setRouteForm({
      routeName: '',
      routeNumber: `RT-0${routes.length + 1}`,
      startPoint: 'Sheohar Zero Mile',
      endPoint: 'BRC School Campus',
      vehicleId: vehicles.find((v) => v.status === 'ACTIVE')?.id || '',
      status: 'ACTIVE',
    });
    setIsRouteModalOpen(true);
  };

  const handleOpenEditRoute = (r: TransportRoute) => {
    setEditingRoute(r);
    setRouteForm({
      routeName: r.routeName || r.name || '',
      routeNumber: r.routeNumber || '',
      startPoint: r.startPoint || 'Sheohar Zero Mile',
      endPoint: r.endPoint || 'BRC School Campus',
      vehicleId: r.vehicleId || '',
      status: (r.status as any) || 'ACTIVE',
    });
    setIsRouteModalOpen(true);
  };

  const handleSaveRoute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!routeForm.routeName.trim()) {
      showNotification('Route Name is required.', true);
      return;
    }
    if (!routeForm.startPoint.trim()) {
      showNotification('Starting Point is required.', true);
      return;
    }
    if (!routeForm.endPoint.trim()) {
      showNotification('Destination is required.', true);
      return;
    }

    setIsSubmitting(true);
    try {
      if (editingRoute) {
        const updated = await api.updateRoute(editingRoute.id, routeForm);
        setRoutes((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
        showNotification(`Route ${updated.routeName} updated successfully.`);
      } else {
        const created = await api.createRoute(routeForm);
        setRoutes((prev) => [created, ...prev]);
        setSelectedRouteId(created.id);
        showNotification(`Route ${created.routeName} created successfully.`);
      }
      setIsRouteModalOpen(false);
      await loadTransportData();
    } catch (err: any) {
      showNotification(err.message || 'Error saving route', true);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteRoute = async (id: string) => {
    setIsSubmitting(true);
    try {
      await api.deleteRoute(id);
      setRoutes((prev) => prev.filter((r) => r.id !== id));
      if (selectedRouteId === id) {
        setSelectedRouteId(routes.find((r) => r.id !== id)?.id || '');
      }
      showNotification('Route deleted successfully.');
      setDeleteConfirm(null);
      await loadTransportData();
    } catch (err: any) {
      showNotification(err.message || 'Error deleting route', true);
    } finally {
      setIsSubmitting(false);
    }
  };

  // --- Stop Handlers ---
  const handleOpenAddStop = () => {
    if (!selectedRoute) return;
    setEditingStop(null);
    const existingStops = selectedRoute.stops || [];
    setStopForm({
      stopName: '',
      landmark: '',
      pickupTime: '07:15 AM',
      dropTime: '02:15 PM',
      monthlyFare: 800,
      stopOrder: existingStops.length + 1,
      status: 'ACTIVE',
    });
    setIsStopModalOpen(true);
  };

  const handleOpenEditStop = (stop: RouteStop) => {
    setEditingStop(stop);
    setStopForm({
      stopName: stop.stopName || stop.name || '',
      landmark: stop.landmark || '',
      pickupTime: stop.pickupTime || '07:15 AM',
      dropTime: stop.dropTime || '02:15 PM',
      monthlyFare: Number(stop.monthlyFare ?? stop.fare ?? stop.fee ?? 800),
      stopOrder: stop.stopOrder || 1,
      status: stop.status || 'ACTIVE',
    });
    setIsStopModalOpen(true);
  };

  const handleSaveStop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoute) return;
    if (!stopForm.stopName.trim()) {
      showNotification('Stop Name is required.', true);
      return;
    }
    if (!stopForm.pickupTime.trim()) {
      showNotification('Pickup Time is required.', true);
      return;
    }
    if (!stopForm.dropTime.trim()) {
      showNotification('Drop Time is required.', true);
      return;
    }

    setIsSubmitting(true);
    try {
      if (editingStop) {
        const res = await api.updateRouteStop(selectedRoute.id, editingStop.id, stopForm);
        if (res.route) {
          setRoutes((prev) => prev.map((r) => (r.id === res.route.id ? res.route : r)));
        }
        showNotification(`Stop ${stopForm.stopName} updated successfully.`);
      } else {
        const res = await api.addRouteStop(selectedRoute.id, stopForm);
        if (res.route) {
          setRoutes((prev) => prev.map((r) => (r.id === res.route.id ? res.route : r)));
        }
        showNotification(`Stop ${stopForm.stopName} added to route.`);
      }
      setIsStopModalOpen(false);
      await loadTransportData();
    } catch (err: any) {
      showNotification(err.message || 'Error saving stop', true);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDeleteStop = async (routeId: string, stopId: string) => {
    setIsSubmitting(true);
    try {
      const res = await api.deleteRouteStop(routeId, stopId);
      if (res.route) {
        setRoutes((prev) => prev.map((r) => (r.id === res.route.id ? res.route : r)));
      }
      showNotification('Stop deleted from route.');
      setDeleteConfirm(null);
      await loadTransportData();
    } catch (err: any) {
      showNotification(err.message || 'Error deleting stop', true);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleMoveStop = async (idx: number, direction: 'UP' | 'DOWN') => {
    if (!selectedRoute || !selectedRoute.stops) return;
    const stopsList = [...selectedRoute.stops];
    const targetIdx = direction === 'UP' ? idx - 1 : idx + 1;
    if (targetIdx < 0 || targetIdx >= stopsList.length) return;

    // Swap
    const temp = stopsList[idx];
    stopsList[idx] = stopsList[targetIdx];
    stopsList[targetIdx] = temp;

    const stopIds = stopsList.map((s) => s.id);
    try {
      const updatedRoute = await api.reorderRouteStops(selectedRoute.id, stopIds);
      setRoutes((prev) => prev.map((r) => (r.id === updatedRoute.id ? updatedRoute : r)));
    } catch (err: any) {
      showNotification(err.message || 'Failed to reorder stops', true);
    }
  };

  // --- Student Allocation Handlers ---
  const handleOpenAllocateModal = () => {
    setAllocStudentId('');
    const firstStop = (selectedRoute?.stops || []).find((s) => s.status !== 'INACTIVE' && s.active !== false);
    setAllocStopId(firstStop?.id || '');
    setAllocSearchQuery('');
    setIsAllocateModalOpen(true);
  };

  const handleAllocateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoute || !allocStudentId || !allocStopId) return;
    const targetStop = (selectedRoute.stops || []).find((s) => s.id === allocStopId);
    if (!targetStop) return;
    setIsAllocating(true);
    try {
      await api.allocateTransport(allocStudentId, selectedRoute.id, targetStop.stopName, targetStop.id);
      setIsAllocateModalOpen(false);
      showNotification(`Student successfully allocated to ${selectedRoute.routeName} at ${targetStop.stopName}!`);
      setStudents(api.getStudents());
      await loadTransportData();
    } catch (err: any) {
      showNotification(err?.message || 'Failed to allocate student to route', true);
    } finally {
      setIsAllocating(false);
    }
  };

  const handleDeallocateStudent = async (studentId: string, studentName: string) => {
    try {
      await api.deallocateTransport(studentId);
      setDeallocConfirm(null);
      showNotification(`Transport removed for ${studentName}.`);
      setStudents(api.getStudents());
      await loadTransportData();
    } catch (err: any) {
      showNotification(err?.message || 'Failed to deallocate student', true);
    }
  };

  return (
    <div className="space-y-5">
      {/* Alert Banners */}
      {actionError && (
        <div className="p-3 bg-red-50 border border-red-200 text-red-700 text-xs font-semibold rounded-xl flex items-center justify-between shadow-2xs">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{actionError}</span>
          </div>
          <button onClick={() => setActionError(null)} className="p-1 hover:bg-red-100 rounded">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {actionSuccess && (
        <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold rounded-xl flex items-center justify-between shadow-2xs">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            <span>{actionSuccess}</span>
          </div>
          <button onClick={() => setActionSuccess(null)} className="p-1 hover:bg-emerald-100 rounded">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-slate-900">Campus Transport & Bus Fleet</h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-cyan-100 text-cyan-800">
              {stats.activeBuses} Buses Active
            </span>
            {isLoading && <Loader2 className="w-3.5 h-3.5 text-blue-600 animate-spin" />}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Monitor GPS-enabled school buses, designated stops, driver credentials, and vehicle fitness certifications.
          </p>
        </div>

        <div className="flex items-center bg-slate-100 p-1 rounded-lg border border-slate-200 text-xs font-semibold">
          <button
            onClick={() => setActiveTab('ROUTES')}
            className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
              activeTab === 'ROUTES' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Bus Routes & Stops
          </button>
          <button
            onClick={() => setActiveTab('FLEET')}
            className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
              activeTab === 'FLEET' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Fleet & Vehicle Certs
          </button>
        </div>
      </div>

      {/* Dynamic 5-Metric Dashboard Row */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
        <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Active Buses</span>
            <Bus className="w-4 h-4 text-cyan-600" />
          </div>
          <div className="text-xl font-black text-slate-900">{stats.activeBuses}</div>
          <span className="text-[10px] text-slate-400 font-medium">of {stats.totalVehicles} registered</span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Active Routes</span>
            <Compass className="w-4 h-4 text-blue-600" />
          </div>
          <div className="text-xl font-black text-blue-900">{stats.activeRoutes}</div>
          <span className="text-[10px] text-slate-400 font-medium">of {stats.totalRoutes} corridors</span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Total Stops</span>
            <MapPin className="w-4 h-4 text-rose-600" />
          </div>
          <div className="text-xl font-black text-slate-900">{stats.totalStops}</div>
          <span className="text-[10px] text-slate-400 font-medium">Pick & Drop Points</span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Students in Bus</span>
            <Users className="w-4 h-4 text-purple-600" />
          </div>
          <div className="text-xl font-black text-purple-900">{stats.studentsUsingTransport}</div>
          <span className="text-[10px] text-slate-400 font-medium">Enrolled passengers</span>
        </div>

        <div className="bg-white p-3.5 rounded-xl border border-slate-200 shadow-2xs col-span-2 sm:col-span-1">
          <div className="flex items-center justify-between text-slate-500 mb-1">
            <span className="text-[11px] font-bold uppercase tracking-wider">Available Capacity</span>
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-xl font-black text-emerald-800">{stats.availableCapacity}</div>
          <span className="text-[10px] text-slate-400 font-medium">of {stats.totalCapacity} total seats</span>
        </div>
      </div>

      {/* Tab 1: Bus Routes & Stops */}
      {activeTab === 'ROUTES' ? (
        routes.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-slate-500 space-y-3">
            <Bus className="w-12 h-12 text-slate-300 mx-auto" />
            <p className="font-bold text-slate-800 text-sm">No transport routes available in database</p>
            <p className="text-xs text-slate-400 max-w-sm mx-auto">
              Create school bus routes, assign vehicles, and define designated passenger pick-up and drop-off stops.
            </p>
            {canManage && (
              <button
                type="button"
                onClick={handleOpenAddRoute}
                className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs shadow-xs transition-colors cursor-pointer"
              >
                <PlusCircle className="w-4 h-4" />
                <span>Create First Route</span>
              </button>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Left Column: Route List */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-4 space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Designated Routes ({routes.length})
                </h3>
                {canManage && (
                  <button
                    type="button"
                    onClick={handleOpenAddRoute}
                    className="inline-flex items-center gap-1 text-xs font-bold text-blue-600 hover:text-blue-800 cursor-pointer"
                  >
                    <PlusCircle className="w-3.5 h-3.5" />
                    <span>Add Route</span>
                  </button>
                )}
              </div>

              <div className="space-y-2">
                {routes.map((rt) => {
                  const isSelected = selectedRoute ? rt.id === selectedRoute.id : false;
                  const vehicle = vehicles.find((v) => v.id === rt.vehicleId || v.vehicleNumber === rt.vehicleNumber);
                  const isInactive = rt.status === 'INACTIVE';

                  return (
                    <div
                      key={rt.id}
                      onClick={() => setSelectedRouteId(rt.id)}
                      className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                        isSelected
                          ? 'border-cyan-600 bg-cyan-50/60 ring-1 ring-cyan-600 text-cyan-950 shadow-2xs'
                          : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-1.5">
                            <h4 className="text-xs font-bold text-slate-900">{rt.routeName || rt.name}</h4>
                            {isInactive && (
                              <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-slate-200 text-slate-700">
                                Inactive
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {(rt.stops || []).length} Stops • Driver: {vehicle?.driverName || rt.driverName || 'Not Assigned'}
                          </p>
                        </div>
                        <span className="text-[10px] font-mono font-bold bg-white px-2 py-0.5 rounded border border-slate-200 shrink-0 text-slate-800">
                          {vehicle?.vehicleNumber || rt.vehicleNumber || rt.vehicleRegNumber || 'No Bus'}
                        </span>
                      </div>

                      <div className="flex items-center justify-between mt-2 pt-2 border-t border-slate-100 text-[10px] text-slate-400">
                        <span>{rt.assignedStudentsCount || 0} Students Allocated</span>
                        {canManage && (
                          <div className="flex items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => handleOpenEditRoute(rt)}
                              className="text-slate-500 hover:text-blue-600 p-0.5"
                              title="Edit Route"
                            >
                              <Edit2 className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteConfirm({
                                  type: 'ROUTE',
                                  id: rt.id,
                                  title: `Route: ${rt.routeName || rt.name}`,
                                })
                              }
                              className="text-slate-400 hover:text-red-600 p-0.5"
                              title="Delete Route"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right 2 Columns: Selected Route's Stops */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 lg:col-span-2 space-y-4">
              {/* Route Summary Header */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-slate-200 gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900">{selectedRoute?.routeName || selectedRoute?.name || 'Route Stops'}</h3>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        selectedRoute?.status === 'INACTIVE'
                          ? 'bg-slate-200 text-slate-700'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {selectedRoute?.status || 'ACTIVE'}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-bold">
                      GPS Active
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">
                    Terminus: <strong className="text-slate-700">{selectedRoute?.startPoint || 'Campus'}</strong> ➔ <strong className="text-slate-700">{selectedRoute?.endPoint || 'School Destination'}</strong>
                  </p>
                  <p className="text-[11px] text-slate-400 mt-0.5">
                    Assigned Vehicle: <strong className="font-mono text-slate-800">{selectedRoute?.vehicleNumber || 'None'}</strong> • Driver:{' '}
                    <strong className="text-slate-800">{selectedRoute?.driverName || 'Not Assigned'}</strong> ({selectedRoute?.driverPhone || 'N/A'})
                  </p>
                </div>

                {canManage && selectedRoute && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleOpenAddStop}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer"
                    >
                      <PlusCircle className="w-3.5 h-3.5" />
                      <span>Add Stop</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleOpenEditRoute(selectedRoute)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold transition-colors cursor-pointer"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                      <span>Edit Route</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Stops Table */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <tr>
                      <th className="p-3 w-20">Order</th>
                      <th className="p-3">Stop Name & Landmark</th>
                      <th className="p-3">Pickup Time (AM)</th>
                      <th className="p-3">Drop Time (PM)</th>
                      <th className="p-3 text-right">Monthly Fare</th>
                      <th className="p-3 text-center">Status</th>
                      {canManage && <th className="p-3 text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {((selectedRoute?.stops) || []).length === 0 ? (
                      <tr>
                        <td colSpan={canManage ? 7 : 6} className="p-8 text-center text-slate-400">
                          <MapPin className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                          <p className="font-semibold text-slate-600 text-xs">No stops recorded for this route.</p>
                          {canManage && (
                            <button
                              type="button"
                              onClick={handleOpenAddStop}
                              className="mt-2 text-xs text-blue-600 font-bold hover:underline cursor-pointer"
                            >
                              + Add designated bus stop
                            </button>
                          )}
                        </td>
                      </tr>
                    ) : (
                      ((selectedRoute?.stops) || []).map((stop, idx) => (
                        <tr key={stop.id || idx} className="hover:bg-slate-50/80 transition-colors">
                          <td className="p-3">
                            <div className="flex items-center gap-1 font-bold text-slate-700">
                              <span>#{stop.stopOrder || idx + 1}</span>
                              {canManage && (
                                <div className="flex flex-col ml-1">
                                  <button
                                    type="button"
                                    disabled={idx === 0}
                                    onClick={() => handleMoveStop(idx, 'UP')}
                                    className="p-0.5 text-slate-400 hover:text-slate-800 disabled:opacity-20 cursor-pointer"
                                    title="Move Up"
                                  >
                                    <ArrowUp className="w-3 h-3" />
                                  </button>
                                  <button
                                    type="button"
                                    disabled={idx === (selectedRoute.stops?.length || 0) - 1}
                                    onClick={() => handleMoveStop(idx, 'DOWN')}
                                    className="p-0.5 text-slate-400 hover:text-slate-800 disabled:opacity-20 cursor-pointer"
                                    title="Move Down"
                                  >
                                    <ArrowDown className="w-3 h-3" />
                                  </button>
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="p-3">
                            <div className="flex items-start gap-1.5">
                              <MapPin className="w-3.5 h-3.5 text-rose-500 mt-0.5 shrink-0" />
                              <div>
                                <span className="font-bold text-slate-900 block">{stop.stopName || stop.name}</span>
                                {stop.landmark && (
                                  <span className="text-[10px] text-slate-400 block">{stop.landmark}</span>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="p-3 font-mono font-bold text-blue-900">{stop.pickupTime || '—'}</td>
                          <td className="p-3 font-mono text-slate-600">{stop.dropTime || '—'}</td>
                          <td className="p-3 text-right font-bold text-emerald-700 font-mono">
                            ₹{Number(stop.monthlyFare ?? stop.fare ?? stop.fee ?? 0).toLocaleString('en-IN')}
                          </td>
                          <td className="p-3 text-center">
                            <span
                              className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                stop.status === 'INACTIVE'
                                  ? 'bg-slate-200 text-slate-600'
                                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                              }`}
                            >
                              {stop.status || 'ACTIVE'}
                            </span>
                          </td>
                          {canManage && (
                            <td className="p-3 text-right">
                              <div className="flex items-center justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => handleOpenEditStop(stop)}
                                  className="p-1 text-slate-500 hover:text-blue-600 rounded transition-colors"
                                  title="Edit Stop"
                                >
                                  <Edit2 className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setDeleteConfirm({
                                      type: 'STOP',
                                      id: selectedRoute.id,
                                      subId: stop.id,
                                      title: `Stop: ${stop.stopName}`,
                                    })
                                  }
                                  className="p-1 text-slate-400 hover:text-red-600 rounded transition-colors"
                                  title="Delete Stop"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Bus Capacity & Route Passenger Allocation Section */}
              <div className="pt-4 border-t border-slate-200 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                        <Users className="w-4 h-4 text-purple-600" />
                        <span>Enrolled Student Passengers ({allocatedStudents.length})</span>
                      </h4>
                      {isBusFull && (
                        <span className="px-2 py-0.5 rounded bg-red-100 text-red-800 text-[10px] font-bold">
                          Bus at Full Capacity
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Roster of students allocated to bus stops along {selectedRoute?.routeName || 'this corridor'}.
                    </p>
                  </div>

                  {canManage && selectedRoute && (
                    <button
                      type="button"
                      onClick={handleOpenAllocateModal}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer"
                    >
                      <UserPlus className="w-3.5 h-3.5" />
                      <span>Allocate Student</span>
                    </button>
                  )}
                </div>

                {/* Bus Capacity Bar */}
                {assignedVehicle && (
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-slate-700">
                        Bus {assignedVehicle.vehicleNumber} ({assignedVehicle.model || 'Campus Shuttle'}) Seating
                      </span>
                      <span className="font-bold text-slate-800 font-mono">
                        {allocatedStudents.length} / {assignedVehicle.capacity} Seats ({Math.round((allocatedStudents.length / Math.max(1, assignedVehicle.capacity)) * 100)}%)
                      </span>
                    </div>
                    <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          isBusFull ? 'bg-red-500' : allocatedStudents.length / assignedVehicle.capacity > 0.85 ? 'bg-amber-500' : 'bg-emerald-500'
                        }`}
                        style={{
                          width: `${Math.min(100, Math.round((allocatedStudents.length / Math.max(1, assignedVehicle.capacity)) * 100))}%`,
                        }}
                      />
                    </div>
                  </div>
                )}

                {/* Passenger List Table */}
                <div className="border border-slate-200 rounded-xl overflow-hidden">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                      <tr>
                        <th className="p-3">Student Name</th>
                        <th className="p-3">Admission No</th>
                        <th className="p-3">Class & Section</th>
                        <th className="p-3">Designated Stop</th>
                        <th className="p-3 text-right">Monthly Fare</th>
                        <th className="p-3">Parent Phone</th>
                        {canManage && <th className="p-3 text-right">Actions</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {allocatedStudents.length === 0 ? (
                        <tr>
                          <td colSpan={canManage ? 7 : 6} className="p-6 text-center text-slate-400">
                            <Users className="w-7 h-7 text-slate-300 mx-auto mb-1.5" />
                            <p className="font-semibold text-slate-600 text-xs">No students currently allocated to this route.</p>
                            {canManage && (
                              <button
                                type="button"
                                onClick={handleOpenAllocateModal}
                                className="mt-1.5 text-xs text-purple-600 font-bold hover:underline cursor-pointer"
                              >
                                + Allocate student passenger to route
                              </button>
                            )}
                          </td>
                        </tr>
                      ) : (
                        allocatedStudents.map((st) => (
                          <tr key={st.id} className="hover:bg-slate-50/80 transition-colors">
                            <td className="p-3">
                              <span className="font-bold text-slate-900 block">{st.name}</span>
                              <span className="text-[10px] text-slate-400 font-mono">Roll: {st.rollNumber || '—'}</span>
                            </td>
                            <td className="p-3 font-mono font-bold text-slate-700">{st.admissionNumber}</td>
                            <td className="p-3">
                              <span className="px-2 py-0.5 rounded bg-blue-50 text-blue-800 font-bold text-[10px] border border-blue-200">
                                {st.className} - {st.section}
                              </span>
                            </td>
                            <td className="p-3">
                              <div className="flex items-center gap-1.5">
                                <MapPin className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                                <span className="font-semibold text-slate-800">{st.transportStopName || 'Assigned Stop'}</span>
                              </div>
                            </td>
                            <td className="p-3 text-right font-bold text-emerald-700 font-mono">
                              ₹{Number(st.transportMonthlyFee || 0).toLocaleString('en-IN')}/mo
                            </td>
                            <td className="p-3 font-mono text-slate-600">
                              {st.primaryPhone || st.parentPhone || st.emergencyContact || '—'}
                            </td>
                            {canManage && (
                              <td className="p-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => setDeallocConfirm({ studentId: st.id, studentName: st.name })}
                                  className="px-2 py-1 text-[11px] font-semibold text-red-600 hover:text-red-800 hover:bg-red-50 rounded transition-colors cursor-pointer"
                                  title="Deallocate from Bus Route"
                                >
                                  Remove
                                </button>
                              </td>
                            )}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )
      ) : null}

      {/* Tab 2: Fleet & Vehicle Certs */}
      {activeTab === 'FLEET' ? (
        <div className="space-y-4">
          <div className="flex items-center justify-between pb-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Registered Fleet & Statutory Compliance ({vehicles.length})
            </h3>
            {canManage && (
              <button
                type="button"
                onClick={handleOpenAddVehicle}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer"
              >
                <PlusCircle className="w-3.5 h-3.5" />
                <span>Add Vehicle</span>
              </button>
            )}
          </div>

          {vehicles.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-slate-500 space-y-3">
              <Bus className="w-12 h-12 text-slate-300 mx-auto" />
              <p className="font-bold text-slate-800 text-sm">No vehicles in transport fleet</p>
              <p className="text-xs text-slate-400 max-w-sm mx-auto">
                Register school buses, vans, drivers, fitness certificates, and insurance policies.
              </p>
              {canManage && (
                <button
                  type="button"
                  onClick={handleOpenAddVehicle}
                  className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold text-xs shadow-xs transition-colors cursor-pointer"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Register First Vehicle</span>
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {vehicles.map((v) => {
                const fitness = getExpiryStatus(v.fitnessExpiry);
                const insurance = getExpiryStatus(v.insuranceExpiry);
                const permit = getExpiryStatus(v.permitExpiry);
                const pollution = getExpiryStatus(v.pollutionExpiry);

                return (
                  <div
                    key={v.id}
                    className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-3 hover:border-slate-300 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="text-base font-bold text-slate-900">
                          {v.busName ? `${v.busName} • ` : ''}{v.model || `School ${v.vehicleType || 'BUS'}`}
                        </h3>
                        <div className="flex items-center gap-2 mt-1">
                          <span className="font-mono text-xs font-bold text-blue-900 bg-blue-50 px-2 py-0.5 rounded border border-blue-200 inline-block">
                            {v.vehicleNumber || v.registrationNumber}
                          </span>
                          {v.busCode && (
                            <span className="text-[10px] font-bold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                              {v.busCode}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            v.status === 'ACTIVE'
                              ? 'bg-emerald-100 text-emerald-800'
                              : v.status === 'MAINTENANCE'
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-slate-200 text-slate-700'
                          }`}
                        >
                          {v.status}
                        </span>
                        {canManage && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleOpenEditVehicle(v)}
                              className="p-1 text-slate-400 hover:text-blue-600 rounded transition-colors"
                              title="Edit Vehicle"
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setDeleteConfirm({
                                  type: 'VEHICLE',
                                  id: v.id,
                                  title: `Vehicle: ${v.vehicleNumber || v.registrationNumber}`,
                                })
                              }
                              className="p-1 text-slate-400 hover:text-red-600 rounded transition-colors"
                              title="Delete Vehicle"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs border-t border-slate-100 pt-3">
                      <div>
                        <span className="text-slate-400 block text-[11px]">Driver Name</span>
                        <span className="font-bold text-slate-800">{v.driverName}</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[11px]">Driver Contact</span>
                        <span className="font-semibold text-slate-800 flex items-center gap-1">
                          <Phone className="w-3 h-3 text-slate-400" />
                          <span>{v.driverPhone || v.driverContact || 'N/A'}</span>
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[11px]">Seating Capacity</span>
                        <span className="font-semibold text-slate-800">{v.capacity} Passenger Seats</span>
                      </div>
                      <div>
                        <span className="text-slate-400 block text-[11px]">GPS Device</span>
                        <span className="font-semibold text-emerald-700 flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Installed & Active</span>
                        </span>
                      </div>
                      {v.rcNumber && (
                        <div>
                          <span className="text-slate-400 block text-[11px]">RC Number</span>
                          <span className="font-mono text-slate-700">{v.rcNumber}</span>
                        </div>
                      )}
                      {v.permitDetails && (
                        <div>
                          <span className="text-slate-400 block text-[11px]">Commercial Permit</span>
                          <span className="font-mono text-slate-700">{v.permitDetails}</span>
                        </div>
                      )}
                    </div>

                    {/* Statutory Expiry Dates with Clear Indicators */}
                    <div className="p-3 bg-slate-50/80 rounded-lg border border-slate-200/80 space-y-2 text-xs">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500 block">
                        Statutory Certifications & Expiry Status
                      </span>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div className="flex items-center justify-between p-1.5 bg-white rounded border border-slate-200/60">
                          <span className="text-slate-600 text-[11px]">Fitness Cert:</span>
                          <span className={`px-2 py-0.5 rounded text-[10px] border ${fitness.badge}`}>
                            {fitness.label}
                          </span>
                        </div>

                        <div className="flex items-center justify-between p-1.5 bg-white rounded border border-slate-200/60">
                          <span className="text-slate-600 text-[11px]">Insurance Policy:</span>
                          <span className={`px-2 py-0.5 rounded text-[10px] border ${insurance.badge}`}>
                            {insurance.label}
                          </span>
                        </div>

                        <div className="flex items-center justify-between p-1.5 bg-white rounded border border-slate-200/60">
                          <span className="text-slate-600 text-[11px]">Route Permit:</span>
                          <span className={`px-2 py-0.5 rounded text-[10px] border ${permit.badge}`}>
                            {permit.label}
                          </span>
                        </div>

                        <div className="flex items-center justify-between p-1.5 bg-white rounded border border-slate-200/60">
                          <span className="text-slate-600 text-[11px]">PUC / Pollution:</span>
                          <span className={`px-2 py-0.5 rounded text-[10px] border ${pollution.badge}`}>
                            {pollution.label}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {/* --- MODAL: Add / Edit Vehicle --- */}
      {isVehicleModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-2xl my-6 overflow-hidden flex flex-col max-h-[90vh]">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <h3 className="text-base font-bold">
                {editingVehicle ? 'Edit Transport Vehicle' : 'Register New Fleet Vehicle'}
              </h3>
              <button
                onClick={() => setIsVehicleModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveVehicle} className="p-6 space-y-4 overflow-y-auto text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">
                    Vehicle Number / Registration *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. BR-06-P-6401"
                    value={vehicleForm.vehicleNumber}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, vehicleNumber: e.target.value.toUpperCase() })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Bus Name / Code</label>
                  <input
                    type="text"
                    placeholder="e.g. Campus Bus 01"
                    value={vehicleForm.busName}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, busName: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Vehicle Model</label>
                  <input
                    type="text"
                    placeholder="e.g. Tata Starbus 45S"
                    value={vehicleForm.model}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, model: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Passenger Capacity (Seats) *</label>
                  <input
                    type="number"
                    required
                    min={1}
                    value={vehicleForm.capacity}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, capacity: Number(e.target.value) || 0 })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Driver Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="Driver's Full Name"
                    value={vehicleForm.driverName}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, driverName: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Driver Contact Phone *</label>
                  <input
                    type="tel"
                    required
                    placeholder="e.g. 9876500111"
                    value={vehicleForm.driverPhone}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, driverPhone: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Conductor / Helper Name</label>
                  <input
                    type="text"
                    placeholder="Conductor Name"
                    value={vehicleForm.conductorName}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, conductorName: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Fleet Operational Status</label>
                  <select
                    value={vehicleForm.status}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, status: e.target.value as any })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-medium"
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="MAINTENANCE">UNDER MAINTENANCE</option>
                    <option value="INACTIVE">INACTIVE</option>
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">RC / Registration Details</label>
                  <input
                    type="text"
                    placeholder="e.g. RC-BR06-6401"
                    value={vehicleForm.rcNumber}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, rcNumber: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Commercial Permit Details</label>
                  <input
                    type="text"
                    placeholder="e.g. BR-COMM-2024-8841"
                    value={vehicleForm.permitDetails}
                    onChange={(e) => setVehicleForm({ ...vehicleForm, permitDetails: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200">
                <span className="text-[11px] font-bold uppercase tracking-wider text-slate-600 block mb-2">
                  Statutory Expiry Dates
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Fitness Certificate Expiry</label>
                    <input
                      type="date"
                      value={vehicleForm.fitnessExpiry}
                      onChange={(e) => setVehicleForm({ ...vehicleForm, fitnessExpiry: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Insurance Policy Expiry</label>
                    <input
                      type="date"
                      value={vehicleForm.insuranceExpiry}
                      onChange={(e) => setVehicleForm({ ...vehicleForm, insuranceExpiry: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Permit Expiry Date</label>
                    <input
                      type="date"
                      value={vehicleForm.permitExpiry}
                      onChange={(e) => setVehicleForm({ ...vehicleForm, permitExpiry: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-slate-700 mb-1">Pollution (PUC) Expiry</label>
                    <input
                      type="date"
                      value={vehicleForm.pollutionExpiry}
                      onChange={(e) => setVehicleForm({ ...vehicleForm, pollutionExpiry: e.target.value })}
                      className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsVehicleModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save Vehicle</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- MODAL: Add / Edit Route --- */}
      {isRouteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-xl my-6 overflow-hidden flex flex-col">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <h3 className="text-base font-bold">
                {editingRoute ? 'Edit Transit Route' : 'Create New Transit Route'}
              </h3>
              <button
                onClick={() => setIsRouteModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveRoute} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Route Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Route 1: Sheohar Town — Shahpur Road — BRC Campus"
                  value={routeForm.routeName}
                  onChange={(e) => setRouteForm({ ...routeForm, routeName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-medium"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Starting Point *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Sheohar Zero Mile"
                    value={routeForm.startPoint}
                    onChange={(e) => setRouteForm({ ...routeForm, startPoint: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Destination / School *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. BRC School Campus"
                    value={routeForm.endPoint}
                    onChange={(e) => setRouteForm({ ...routeForm, endPoint: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Assigned Fleet Vehicle</label>
                  <select
                    value={routeForm.vehicleId}
                    onChange={(e) => setRouteForm({ ...routeForm, vehicleId: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-medium bg-white"
                  >
                    <option value="">-- No Bus Assigned --</option>
                    {vehicles.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.vehicleNumber} ({v.busName || v.model || 'Bus'}) - Driver: {v.driverName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Route Status</label>
                  <select
                    value={routeForm.status}
                    onChange={(e) => setRouteForm({ ...routeForm, status: e.target.value as any })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-medium"
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="INACTIVE">INACTIVE</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsRouteModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-semibold shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save Route</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- MODAL: Add / Edit Stop --- */}
      {isStopModalOpen && selectedRoute && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg my-6 overflow-hidden flex flex-col">
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between shrink-0">
              <div>
                <h3 className="text-base font-bold">
                  {editingStop ? 'Edit Stop' : 'Add Stop to Route'}
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">{selectedRoute.routeName}</p>
              </div>
              <button
                onClick={() => setIsStopModalOpen(false)}
                className="text-slate-400 hover:text-white p-1 rounded"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveStop} className="p-6 space-y-4 text-xs">
              <div>
                <label className="block font-semibold text-slate-700 mb-1">Stop Name *</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Shahpur Road Crossing"
                  value={stopForm.stopName}
                  onChange={(e) => setStopForm({ ...stopForm, stopName: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg font-bold"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-700 mb-1">Landmark / Specific Location</label>
                <input
                  type="text"
                  placeholder="e.g. Near Sadar Hospital Gate"
                  value={stopForm.landmark}
                  onChange={(e) => setStopForm({ ...stopForm, landmark: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Pickup Time (AM) *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 07:15 AM"
                    value={stopForm.pickupTime}
                    onChange={(e) => setStopForm({ ...stopForm, pickupTime: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Drop Time (PM) *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. 02:15 PM"
                    value={stopForm.dropTime}
                    onChange={(e) => setStopForm({ ...stopForm, dropTime: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Monthly Fare (₹) *</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={stopForm.monthlyFare}
                    onChange={(e) => setStopForm({ ...stopForm, monthlyFare: Number(e.target.value) || 0 })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-mono font-bold text-emerald-800"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Stop Status</label>
                  <select
                    value={stopForm.status}
                    onChange={(e) => setStopForm({ ...stopForm, status: e.target.value as any })}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg font-medium"
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="INACTIVE">INACTIVE</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setIsStopModalOpen(false)}
                  className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Save Stop</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* --- MODAL: Delete Confirmation --- */}
      {deleteConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-full bg-red-100 text-red-600 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-900">Confirm Deletion</h4>
                <p className="text-xs text-slate-500 mt-1">
                  Are you sure you want to delete <strong className="text-slate-800">{deleteConfirm.title}</strong>? This action cannot be undone.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 text-xs">
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => setDeleteConfirm(null)}
                className="px-3 py-1.5 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmitting}
                onClick={() => {
                  if (deleteConfirm.type === 'VEHICLE') {
                    handleDeleteVehicle(deleteConfirm.id);
                  } else if (deleteConfirm.type === 'ROUTE') {
                    handleDeleteRoute(deleteConfirm.id);
                  } else if (deleteConfirm.type === 'STOP' && deleteConfirm.subId) {
                    handleDeleteStop(deleteConfirm.id, deleteConfirm.subId);
                  }
                }}
                className="px-4 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-semibold shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Delete</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* --- MODAL: Allocate Student to Route --- */}
      {isAllocateModalOpen && selectedRoute && (() => {
        const availableStops = (selectedRoute.stops || []).filter((s) => s.status !== 'INACTIVE' && s.active !== false);
        const selectedStop = availableStops.find((s) => s.id === allocStopId) || availableStops[0];
        const fare = Number(selectedStop?.monthlyFare ?? selectedStop?.fare ?? selectedStop?.fee ?? 0);

        // Filter active students for selection
        const candidateStudents = students.filter((s) => {
          if (s.status !== 'ACTIVE') return false;
          if (!allocSearchQuery.trim()) return true;
          const q = allocSearchQuery.toLowerCase();
          return (
            s.name.toLowerCase().includes(q) ||
            s.admissionNumber.toLowerCase().includes(q) ||
            (s.className && s.className.toLowerCase().includes(q))
          );
        });

        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
            <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-lg p-6 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                <div className="flex items-center gap-2">
                  <UserPlus className="w-5 h-5 text-purple-600" />
                  <div>
                    <h3 className="font-bold text-base text-slate-900">Allocate Student to Route</h3>
                    <p className="text-xs text-slate-500">{selectedRoute.routeName}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsAllocateModalOpen(false)}
                  className="text-slate-400 hover:text-slate-600 font-bold p-1 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isBusFull && (
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-red-800 text-xs flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
                  <span>
                    Warning: Bus <strong>{assignedVehicle?.vehicleNumber}</strong> has reached full capacity ({assignedVehicle?.capacity} seats).
                  </span>
                </div>
              )}

              <form onSubmit={handleAllocateSubmit} className="space-y-4 text-xs">
                {/* Student Selection with Search */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Search & Select Student</label>
                  <div className="relative mb-2">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5" />
                    <input
                      type="text"
                      placeholder="Filter by name, admission no, or class..."
                      value={allocSearchQuery}
                      onChange={(e) => setAllocSearchQuery(e.target.value)}
                      className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                    />
                  </div>
                  <select
                    value={allocStudentId}
                    onChange={(e) => setAllocStudentId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-medium"
                    required
                  >
                    <option value="">-- Choose active student --</option>
                    {candidateStudents.slice(0, 50).map((st) => (
                      <option key={st.id} value={st.id}>
                        {st.name} ({st.admissionNumber} • {st.className}-{st.section}) {st.transportRequired ? '• Currently on bus' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Designated Stop */}
                <div>
                  <label className="block font-semibold text-slate-700 mb-1">Designated Bus Stop</label>
                  <select
                    value={allocStopId}
                    onChange={(e) => setAllocStopId(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-medium"
                    required
                  >
                    {availableStops.length === 0 ? (
                      <option value="">No stops configured for this route</option>
                    ) : (
                      availableStops.map((sp) => (
                        <option key={sp.id} value={sp.id}>
                          {sp.stopName} (Pickup: {sp.pickupTime}, Drop: {sp.dropTime}) — ₹{Number(sp.monthlyFare ?? sp.fare ?? sp.fee ?? 0).toLocaleString('en-IN')}/mo
                        </option>
                      ))
                    )}
                  </select>
                </div>

                {/* Summary Card */}
                {selectedRoute && (
                  <div className="p-3 bg-purple-50/70 border border-purple-200 rounded-lg space-y-1.5 text-[11px] text-slate-700">
                    <div className="flex justify-between">
                      <span className="text-slate-500">Bus / Vehicle:</span>
                      <strong className="font-mono text-slate-900">{selectedRoute.vehicleNumber || 'No Bus Assigned'}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Driver & Contact:</span>
                      <strong className="text-slate-900">{selectedRoute.driverName || 'N/A'} {selectedRoute.driverPhone ? `(${selectedRoute.driverPhone})` : ''}</strong>
                    </div>
                    <div className="flex justify-between pt-1 border-t border-purple-200/60 font-semibold">
                      <span className="text-slate-600">Monthly Transport Fare:</span>
                      <strong className="text-emerald-800 font-mono text-xs">₹{fare.toLocaleString('en-IN')} / mo</strong>
                    </div>
                  </div>
                )}

                <div className="flex justify-end gap-2 pt-3 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => setIsAllocateModalOpen(false)}
                    className="px-4 py-2 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 font-semibold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isAllocating || !allocStudentId || !allocStopId}
                    className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white rounded-lg font-bold shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isAllocating && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>Allocate Student</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}

      {/* --- MODAL: Deallocate Student Confirmation --- */}
      {deallocConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-xs p-4">
          <div className="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md p-6 space-y-4">
            <div className="flex items-start gap-3">
              <div className="p-2 rounded-full bg-amber-100 text-amber-700 shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h4 className="text-sm font-bold text-slate-900">Remove Transport Allocation</h4>
                <p className="text-xs text-slate-500 mt-1">
                  Are you sure you want to remove school bus transport for <strong className="text-slate-800">{deallocConfirm.studentName}</strong>? The student will be marked as a Day Scholar and their Transport Fee head will be deactivated in their fee profile.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100 text-xs">
              <button
                type="button"
                onClick={() => setDeallocConfirm(null)}
                className="px-3 py-1.5 border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleDeallocateStudent(deallocConfirm.studentId, deallocConfirm.studentName)}
                className="px-4 py-1.5 bg-red-600 hover:bg-red-700 text-white rounded-lg font-semibold shadow-xs cursor-pointer"
              >
                Confirm Removal
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
