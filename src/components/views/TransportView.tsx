import React, { useState } from 'react';
import {
  AlertTriangle,
  Bus,
  CheckCircle2,
  Clock,
  FileCheck,
  MapPin,
  Phone,
  PlusCircle,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { TransportRoute, TransportVehicle } from '../../types';
import { api } from '../../services/api';

export const TransportView: React.FC = () => {
  const [vehicles, setVehicles] = useState<TransportVehicle[]>(() => api.getVehicles());
  const [routes, setRoutes] = useState<TransportRoute[]>(() => api.getRoutes());
  const students = api.getStudents();

  const [activeTab, setActiveTab] = useState<'ROUTES' | 'FLEET'>('ROUTES');
  const [selectedRoute, setSelectedRoute] = useState<TransportRoute | null>(() => routes[0] || null);

  const assignedCount = students.filter((s) => s.transportRouteId).length;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-5 rounded-xl border border-slate-200 shadow-xs">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-bold text-slate-900">Campus Transport & Bus Fleet</h2>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-cyan-100 text-cyan-800">
              {vehicles.length} Buses Active
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Monitor GPS-enabled school buses, designated stops, driver credentials, and vehicle fitness certifications.
          </p>
        </div>

        <div className="flex items-center bg-slate-100 p-1 rounded-lg border border-slate-200 text-xs font-semibold">
          <button
            onClick={() => setActiveTab('ROUTES')}
            className={`px-3 py-1.5 rounded-md transition-colors ${
              activeTab === 'ROUTES' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Bus Routes & Stops
          </button>
          <button
            onClick={() => setActiveTab('FLEET')}
            className={`px-3 py-1.5 rounded-md transition-colors ${
              activeTab === 'FLEET' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            Fleet & Vehicle Certs
          </button>
        </div>
      </div>

      {activeTab === 'ROUTES' ? (
        routes.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-slate-500 space-y-2">
            <Bus className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="font-bold text-slate-700 text-sm">No transport routes available</p>
            <p className="text-xs text-slate-400">Routes configured in the database will appear here.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* Route List */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-4 space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-2">
                Designated Routes
              </h3>
              {routes.map((rt) => {
                const isSelected = selectedRoute ? rt.id === selectedRoute.id : false;
                const vehicle = vehicles.find((v) => v.id === rt.vehicleId);

                return (
                  <div
                    key={rt.id}
                    onClick={() => setSelectedRoute(rt)}
                    className={`p-3.5 rounded-xl border cursor-pointer transition-all ${
                      isSelected
                        ? 'border-cyan-600 bg-cyan-50/60 ring-1 ring-cyan-600 text-cyan-950'
                        : 'border-slate-200 hover:bg-slate-50 text-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <h4 className="text-xs font-bold">{rt.name || rt.routeName}</h4>
                      <span className="text-[10px] font-mono font-bold bg-white px-1.5 py-0.5 rounded border border-slate-200">
                        {vehicle?.registrationNumber || rt.vehicleRegNumber || '—'}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1">
                      {(rt.stops || []).length} Stops • Driver: {vehicle?.driverName || 'Not Assigned'}
                    </p>
                  </div>
                );
              })}
            </div>

            {/* Stops Timeline (Right 2 cols) */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 lg:col-span-2 space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">{selectedRoute?.name || selectedRoute?.routeName || 'Route Stops'}</h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Terminus: {selectedRoute?.startPoint || 'School'} ➔ {selectedRoute?.endPoint || 'Destination'}
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded bg-emerald-100 text-emerald-800 text-xs font-bold">
                  GPS Active
                </span>
              </div>

              {/* Stops Table */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-semibold">
                    <tr>
                      <th className="p-3">Order</th>
                      <th className="p-3">Stop Name & Landmark</th>
                      <th className="p-3">Pickup Time (AM)</th>
                      <th className="p-3">Drop Time (PM)</th>
                      <th className="p-3 text-right">Monthly Fare</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {((selectedRoute?.stops) || []).length === 0 ? (
                      <tr>
                        <td colSpan={5} className="p-6 text-center text-slate-400">
                          No stops recorded for this route.
                        </td>
                      </tr>
                    ) : (
                      ((selectedRoute?.stops) || []).map((stop, idx) => (
                        <tr key={stop.id || idx} className="hover:bg-slate-50">
                          <td className="p-3 font-bold text-slate-700">Stop #{idx + 1}</td>
                          <td className="p-3 font-bold text-slate-900">
                            <div className="flex items-center gap-1.5">
                              <MapPin className="w-3.5 h-3.5 text-red-500" />
                              <span>{stop.name || stop.stopName}</span>
                            </div>
                          </td>
                          <td className="p-3 font-mono font-bold text-blue-900">{stop.pickupTime || '—'}</td>
                          <td className="p-3 font-mono text-slate-600">{stop.dropTime || '—'}</td>
                          <td className="p-3 text-right font-bold text-emerald-700">₹{stop.fare || stop.fee || 0}</td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )
      ) : null}

      {activeTab === 'FLEET' ? (
        vehicles.length === 0 ? (
          <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-slate-500 space-y-2">
            <Bus className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="font-bold text-slate-700 text-sm">No transport vehicles available</p>
            <p className="text-xs text-slate-400">Vehicles added to the fleet will appear here.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {vehicles.map((v) => (
              <div
                key={v.id}
                className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-3"
              >
                <div className="flex items-start justify-between">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{v.model || `School ${v.vehicleType}`}</h3>
                    <span className="font-mono text-xs font-bold text-blue-900 bg-blue-50 px-2 py-0.5 rounded border border-blue-200 inline-block mt-1">
                      {v.registrationNumber}
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
                    {v.status}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-2 text-xs border-t border-slate-100 pt-3">
                  <div>
                    <span className="text-slate-400 block text-[11px]">Driver Name</span>
                    <span className="font-bold text-slate-800">{v.driverName}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Driver Contact</span>
                    <span className="font-semibold text-slate-800">{v.driverPhone}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Capacity</span>
                    <span className="font-semibold text-slate-800">{v.capacity} Passenger Seats</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">GPS Device</span>
                    <span className="font-semibold text-emerald-700">Installed & Transmitting</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Fitness Cert Expiry</span>
                    <span className="font-semibold text-slate-800">{v.fitnessExpiry}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 block text-[11px]">Insurance Policy Expiry</span>
                    <span className="font-semibold text-slate-800">{v.insuranceExpiry}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )
      ) : null}
  </div>
);
};
