import React, { useState, useEffect } from 'react';
import {
  Settings,
  Bus,
  Save,
  CheckCircle2,
  AlertCircle,
  GraduationCap,
  Building,
  RefreshCw,
  Edit2,
  X,
} from 'lucide-react';
import { ClassFeeConfiguration, TransportSlab } from '../../types';
import { api } from '../../services/api';

export const ClassFeeConfigPanel: React.FC = () => {
  const [configs, setConfigs] = useState<ClassFeeConfiguration[]>(() => api.getFeeConfigurationsSync());
  const [transportSlabs, setTransportSlabs] = useState<TransportSlab[]>(() => api.getTransportSlabsSync());
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);
  const [editingConfigId, setEditingConfigId] = useState<string | null>(null);
  const [activeSubTab, setActiveSubTab] = useState<'CLASSES' | 'TRANSPORT'>('CLASSES');

  // Working edit state
  const [editForm, setEditForm] = useState<Partial<ClassFeeConfiguration>>({});
  const [editingSlabs, setEditingSlabs] = useState<TransportSlab[]>([]);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const [fetchedConfigs, fetchedSlabs] = await Promise.all([
        api.getFeeConfigurations(),
        api.getTransportSlabs(),
      ]);
      setConfigs(fetchedConfigs);
      setTransportSlabs(fetchedSlabs);
      setEditingSlabs(fetchedSlabs);
    } catch (e) {
      console.warn('Error fetching configs:', e);
    } finally {
      setIsLoading(false);
    }
  };

  const handleStartEdit = (config: ClassFeeConfiguration) => {
    setEditingConfigId(config.id);
    setEditForm({ ...config });
  };

  const handleCancelEdit = () => {
    setEditingConfigId(null);
    setEditForm({});
  };

  const handleSaveConfig = async (id: string) => {
    setIsLoading(true);
    try {
      const updated = await api.updateFeeConfiguration(id, editForm);
      setConfigs((prev) => prev.map((c) => (c.id === id ? updated : c)));
      setEditingConfigId(null);
      setSaveSuccessMsg(`Fee configuration for ${updated.className} updated successfully.`);
      setTimeout(() => setSaveSuccessMsg(null), 4000);
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSlabAmountChange = (slabId: string, newAmount: number) => {
    setEditingSlabs((prev) =>
      prev.map((s) => (s.id === slabId ? { ...s, monthlyAmount: newAmount } : s))
    );
  };

  const handleSaveTransportSlabs = async () => {
    setIsLoading(true);
    try {
      const saved = await api.updateTransportSlabs(editingSlabs);
      setTransportSlabs(saved);
      setSaveSuccessMsg('Transport distance slabs updated successfully.');
      setTimeout(() => setSaveSuccessMsg(null), 4000);
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-4 rounded-xl border border-slate-200">
        <div className="flex items-center gap-2">
          <button
            id="tab-class-fee-config"
            onClick={() => setActiveSubTab('CLASSES')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
              activeSubTab === 'CLASSES'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <GraduationCap className="w-4 h-4" />
            <span>Class Fee Configuration ({configs.length})</span>
          </button>
          <button
            id="tab-transport-slabs-config"
            onClick={() => setActiveSubTab('TRANSPORT')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
              activeSubTab === 'TRANSPORT'
                ? 'bg-blue-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Bus className="w-4 h-4" />
            <span>Transport Distance Slabs ({transportSlabs.length})</span>
          </button>
        </div>

        <button
          onClick={loadData}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900 border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
      </div>

      {saveSuccessMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
          <span>{saveSuccessMsg}</span>
        </div>
      )}

      {/* CLASS CONFIGURATIONS */}
      {activeSubTab === 'CLASSES' && (
        <div className="space-y-4">
          <div className="bg-blue-50/60 border border-blue-200 rounded-xl p-3.5 text-xs text-blue-900">
            <strong>Class-Wise Fee Structure:</strong> Configure standard admission fee (one-time) and monthly tuition fee for each class. These configured amounts automatically apply during new student admission and when generating monthly bills.
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
            {configs.map((config) => {
              const isEditing = editingConfigId === config.id;
              return (
                <div
                  key={config.id}
                  id={`fee-config-card-${config.id}`}
                  className={`bg-white rounded-xl border transition-all p-5 shadow-2xs ${
                    isEditing ? 'border-blue-400 ring-2 ring-blue-100' : 'border-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-800 font-black text-xs flex items-center justify-center">
                        {config.className.replace('Class ', '')}
                      </div>
                      <div>
                        <h4 className="font-bold text-slate-900 text-sm">{config.className}</h4>
                        <span className="text-[11px] text-slate-500 font-medium">
                          Academic Session: {config.academicSession || '2026-2027'}
                        </span>
                      </div>
                    </div>

                    {isEditing ? (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={handleCancelEdit}
                          className="px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:text-slate-800 hover:bg-slate-100 rounded-md transition-colors"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleSaveConfig(config.id)}
                          disabled={isLoading}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-xs font-bold shadow-xs transition-colors"
                        >
                          <Save className="w-3.5 h-3.5" />
                          <span>Save</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        onClick={() => handleStartEdit(config)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-50 rounded-lg transition-colors border border-blue-200"
                      >
                        <Edit2 className="w-3 h-3" />
                        <span>Edit Fees</span>
                      </button>
                    )}
                  </div>

                  {/* Fee Breakdown Inputs / View */}
                  <div className="pt-4 grid grid-cols-2 sm:grid-cols-3 gap-3.5 text-xs">
                    {/* Admission Fee */}
                    <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                      <span className="text-[10px] uppercase font-bold text-slate-500 block mb-1">
                        Admission Fee (1-Time)
                      </span>
                      {isEditing ? (
                        <div className="flex items-center">
                          <span className="text-slate-400 text-xs mr-1">₹</span>
                          <input
                            type="number"
                            min="0"
                            value={editForm.admissionFee ?? config.admissionFee}
                            onChange={(e) =>
                              setEditForm({ ...editForm, admissionFee: Number(e.target.value) || 0 })
                            }
                            className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-xs font-bold text-slate-900"
                          />
                        </div>
                      ) : (
                        <span className="font-bold text-slate-900 text-sm">
                          ₹{(config.admissionFee || 0).toLocaleString('en-IN')}
                        </span>
                      )}
                    </div>

                    {/* Monthly School Fee */}
                    <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                      <span className="text-[10px] uppercase font-bold text-blue-600 block mb-1">
                        Monthly School Fee
                      </span>
                      {isEditing ? (
                        <div className="flex items-center">
                          <span className="text-slate-400 text-xs mr-1">₹</span>
                          <input
                            type="number"
                            min="0"
                            value={editForm.monthlyTuitionFee ?? config.monthlyTuitionFee}
                            onChange={(e) =>
                              setEditForm({ ...editForm, monthlyTuitionFee: Number(e.target.value) || 0 })
                            }
                            className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-xs font-bold text-blue-700"
                          />
                        </div>
                      ) : (
                        <span className="font-bold text-blue-700 text-sm">
                          ₹{(config.monthlyTuitionFee || 0).toLocaleString('en-IN')}{' '}
                          <span className="text-[10px] font-normal text-slate-500">/mo</span>
                        </span>
                      )}
                    </div>

                    {/* Dress Code Fee */}
                    <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                      <span className="text-[10px] uppercase font-bold text-slate-500 block mb-1">
                        Dress Code Kit
                      </span>
                      {isEditing ? (
                        <div className="flex items-center">
                          <span className="text-slate-400 text-xs mr-1">₹</span>
                          <input
                            type="number"
                            min="0"
                            value={editForm.dressCodeFee ?? config.dressCodeFee}
                            onChange={(e) =>
                              setEditForm({ ...editForm, dressCodeFee: Number(e.target.value) || 0 })
                            }
                            className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-xs font-bold text-slate-900"
                          />
                        </div>
                      ) : (
                        <span className="font-bold text-slate-800 text-sm">
                          ₹{(config.dressCodeFee || 0).toLocaleString('en-IN')}
                        </span>
                      )}
                    </div>

                    {/* Books & Stationery */}
                    <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                      <span className="text-[10px] uppercase font-bold text-slate-500 block mb-1">
                        Books & Stationery
                      </span>
                      {isEditing ? (
                        <div className="flex items-center">
                          <span className="text-slate-400 text-xs mr-1">₹</span>
                          <input
                            type="number"
                            min="0"
                            value={editForm.booksStationeryFee ?? config.booksStationeryFee}
                            onChange={(e) =>
                              setEditForm({ ...editForm, booksStationeryFee: Number(e.target.value) || 0 })
                            }
                            className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-xs font-bold text-slate-900"
                          />
                        </div>
                      ) : (
                        <span className="font-bold text-slate-800 text-sm">
                          ₹{(config.booksStationeryFee || 0).toLocaleString('en-IN')}
                        </span>
                      )}
                    </div>

                    {/* Hostel Fee */}
                    <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                      <span className="text-[10px] uppercase font-bold text-slate-500 block mb-1">
                        Hostel Boarding
                      </span>
                      {isEditing ? (
                        <div className="flex items-center">
                          <span className="text-slate-400 text-xs mr-1">₹</span>
                          <input
                            type="number"
                            min="0"
                            value={editForm.hostelFee ?? config.hostelFee}
                            onChange={(e) =>
                              setEditForm({ ...editForm, hostelFee: Number(e.target.value) || 0 })
                            }
                            className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-xs font-bold text-slate-900"
                          />
                        </div>
                      ) : (
                        <span className="font-bold text-slate-800 text-sm">
                          ₹{(config.hostelFee || 0).toLocaleString('en-IN')}{' '}
                          <span className="text-[10px] font-normal text-slate-500">/mo</span>
                        </span>
                      )}
                    </div>

                    {/* Campus Mess Fee */}
                    <div className="bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                      <span className="text-[10px] uppercase font-bold text-slate-500 block mb-1">
                        Campus Mess / Meals
                      </span>
                      {isEditing ? (
                        <div className="flex items-center">
                          <span className="text-slate-400 text-xs mr-1">₹</span>
                          <input
                            type="number"
                            min="0"
                            value={editForm.messFee ?? config.messFee}
                            onChange={(e) =>
                              setEditForm({ ...editForm, messFee: Number(e.target.value) || 0 })
                            }
                            className="w-full bg-white border border-slate-300 rounded px-2 py-1 text-xs font-bold text-slate-900"
                          />
                        </div>
                      ) : (
                        <span className="font-bold text-slate-800 text-sm">
                          ₹{(config.messFee || 0).toLocaleString('en-IN')}{' '}
                          <span className="text-[10px] font-normal text-slate-500">/mo</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TRANSPORT SLABS */}
      {activeSubTab === 'TRANSPORT' && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 space-y-6">
          <div>
            <h3 className="text-base font-bold text-slate-900">Transport Distance Slabs</h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Monthly transport bus fees are determined dynamically based on the student's designated distance slab.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {editingSlabs.map((slab) => (
              <div
                key={slab.id}
                id={`transport-slab-${slab.id}`}
                className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Bus className="w-4 h-4 text-amber-600" />
                    <span className="font-bold text-slate-900 text-sm">{slab.name}</span>
                  </div>
                  <span className="text-[10px] font-bold text-slate-500 bg-white px-2 py-0.5 rounded border border-slate-200">
                    {slab.minDistanceKm} – {slab.maxDistanceKm >= 99 ? '15+' : slab.maxDistanceKm} km
                  </span>
                </div>

                <div className="pt-1">
                  <label className="text-[11px] font-semibold text-slate-600 block mb-1">
                    Monthly Fee (₹)
                  </label>
                  <div className="flex items-center bg-white border border-slate-300 rounded-lg px-3 py-1.5 focus-within:ring-2 focus-within:ring-blue-500">
                    <span className="text-slate-400 text-xs font-bold mr-1">₹</span>
                    <input
                      type="number"
                      min="0"
                      value={slab.monthlyAmount}
                      onChange={(e) => handleSlabAmountChange(slab.id, Number(e.target.value) || 0)}
                      className="w-full text-xs font-bold text-slate-900 focus:outline-none"
                    />
                    <span className="text-[10px] text-slate-400 font-medium">/month</span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="pt-2 flex justify-end">
            <button
              onClick={handleSaveTransportSlabs}
              disabled={isLoading}
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold shadow-xs transition-colors"
            >
              <Save className="w-4 h-4" />
              <span>Save Transport Slabs</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
