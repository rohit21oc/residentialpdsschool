import React, { useState, useEffect, useMemo } from 'react';
import {
  Shield,
  ShieldCheck,
  ShieldAlert,
  UserCheck,
  Users,
  Search,
  Filter,
  RefreshCw,
  Lock,
  Unlock,
  Key,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Sliders,
  Save,
  X,
  Info,
  Check,
  HelpCircle,
  Eye,
  FileText,
  UserX,
} from 'lucide-react';
import {
  User,
  UserRole,
  PermissionKey,
  PermissionModuleGroup,
  PERMISSION_MODULE_GROUPS,
  PERMISSIONS_BY_KEY,
  ROLE_HIERARCHY,
  ROLE_LABELS,
  DEFAULT_ROLE_PERMISSIONS,
  getEffectivePermissions,
  hasPermission,
  canAssignRole,
  canManageUserAccount,
} from '../../types';
import { authService, UserQueryParams } from '../../services/authService';

interface UserRolePermissionsViewProps {
  currentUser: User;
}

export const UserRolePermissionsView: React.FC<UserRolePermissionsViewProps> = ({
  currentUser,
}) => {
  const [activeTab, setActiveTab] = useState<'users' | 'matrix'>('users');
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [selectedUser, setSelectedUser] = useState<any | null>(null);
  const [isEditing, setIsEditing] = useState(false);

  // Edit state for the selected user
  const [selectedRole, setSelectedRole] = useState<UserRole>('TEACHER');
  const [customGranted, setCustomGranted] = useState<Set<string>>(new Set());
  const [customDenied, setCustomDenied] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);

  // Role Matrix state
  const [matrixRoleFilter, setMatrixRoleFilter] = useState<UserRole | 'ALL'>('ALL');
  const [matrixSearch, setMatrixSearch] = useState('');
  const [expandedModules, setExpandedModules] = useState<Set<string>>(
    new Set(PERMISSION_MODULE_GROUPS.map((m) => m.moduleId))
  );

  // Fetch users list
  const fetchUsers = async () => {
    setLoading(true);
    try {
      const res = await authService.getRbacUsers({
        search: searchQuery || undefined,
        role: roleFilter !== 'ALL' ? roleFilter : undefined,
        status: statusFilter !== 'ALL' ? statusFilter : undefined,
      });
      if (res.success && Array.isArray(res.users)) {
        setUsers(res.users);
      }
    } catch (err) {
      console.error('[RBAC] Error loading users:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, [searchQuery, roleFilter, statusFilter]);

  // Handle open editor for user
  const handleOpenEdit = (user: any) => {
    setSelectedUser(user);
    setSelectedRole(user.role);

    // Initial grants / denies
    const granted = new Set<string>();
    const denied = new Set<string>();

    if (Array.isArray(user.customPermissions)) {
      user.customPermissions.forEach((p: string) => granted.add(p));
    }
    if (Array.isArray(user.deniedPermissions)) {
      user.deniedPermissions.forEach((p: string) => denied.add(p));
    }

    setCustomGranted(granted);
    setCustomDenied(denied);
    setIsEditing(true);
    setFeedback(null);
  };

  const handleCloseEdit = () => {
    setIsEditing(false);
    setSelectedUser(null);
    setFeedback(null);
    setConfirmModalOpen(false);
  };

  // Toggle permission for current edited user
  const handleTogglePermission = (key: PermissionKey) => {
    const isDefault = (DEFAULT_ROLE_PERMISSIONS[selectedRole] || []).includes(key);

    setCustomGranted((prevGranted) => {
      setCustomDenied((prevDenied) => {
        const nextGranted = new Set(prevGranted);
        const nextDenied = new Set(prevDenied);

        if (isDefault) {
          // If in default, toggling off means adding to denied
          if (nextDenied.has(key)) {
            nextDenied.delete(key); // Restore default ON
          } else {
            nextDenied.add(key); // Explicitly deny
          }
        } else {
          // If not in default, toggling on means adding to granted
          if (nextGranted.has(key)) {
            nextGranted.delete(key); // Restore default OFF
          } else {
            nextGranted.add(key); // Explicitly grant
          }
        }

        return nextDenied;
      });
      return prevGranted;
    });
  };

  // Quick module helpers
  const handleGrantModule = (moduleGroup: PermissionModuleGroup) => {
    setCustomGranted((prev) => {
      const next = new Set(prev);
      moduleGroup.permissions.forEach((p) => next.add(p.key));
      return next;
    });
    setCustomDenied((prev) => {
      const next = new Set(prev);
      moduleGroup.permissions.forEach((p) => next.delete(p.key));
      return next;
    });
  };

  const handleResetModule = (moduleGroup: PermissionModuleGroup) => {
    setCustomGranted((prev) => {
      const next = new Set(prev);
      moduleGroup.permissions.forEach((p) => next.delete(p.key));
      return next;
    });
    setCustomDenied((prev) => {
      const next = new Set(prev);
      moduleGroup.permissions.forEach((p) => next.delete(p.key));
      return next;
    });
  };

  const handleResetAllToRole = () => {
    setCustomGranted(new Set());
    setCustomDenied(new Set());
  };

  // Calculate changes diff
  const changesDiff = useMemo(() => {
    if (!selectedUser) return { roleChanged: false, added: [], removed: [] };

    const roleChanged = selectedRole !== selectedUser.role;
    const oldEffective = new Set<string>(selectedUser.permissions || []);

    const newEffective = new Set<string>(
      getEffectivePermissions(selectedRole, Array.from(customGranted), Array.from(customDenied))
    );

    const added = Array.from(newEffective).filter((p) => !oldEffective.has(p));
    const removed = Array.from(oldEffective).filter((p) => !newEffective.has(p));

    return { roleChanged, added, removed };
  }, [selectedUser, selectedRole, customGranted, customDenied]);

  // Save changes
  const handleSaveConfirmed = async () => {
    if (!selectedUser) return;
    setSaving(true);
    setFeedback(null);

    try {
      // 1. If role changed, update role first
      if (changesDiff.roleChanged) {
        const roleRes = await authService.updateUserRole(selectedUser.id, selectedRole);
        if (!roleRes.success) {
          throw new Error(roleRes.error || 'Failed to update user role');
        }
      }

      // 2. Update permissions
      const permRes = await authService.updateUserPermissions(
        selectedUser.id,
        Array.from(customGranted),
        Array.from(customDenied)
      );

      if (!permRes.success) {
        throw new Error(permRes.error || 'Failed to update user permissions');
      }

      setFeedback({
        type: 'success',
        message: `Successfully updated permissions and role for ${selectedUser.name}! Changes applied across the cluster.`,
      });

      // Refresh users list
      await fetchUsers();
      setConfirmModalOpen(false);

      setTimeout(() => {
        handleCloseEdit();
      }, 1500);
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err.message || 'An error occurred while updating permissions.',
      });
      setConfirmModalOpen(false);
    } finally {
      setSaving(false);
    }
  };

  // Toggle module collapse in matrix
  const toggleModuleCollapse = (moduleId: string) => {
    setExpandedModules((prev) => {
      const next = new Set(prev);
      if (next.has(moduleId)) next.delete(moduleId);
      else next.add(moduleId);
      return next;
    });
  };

  const isActorSuperAdmin = currentUser.role === 'SUPER_ADMIN';
  const actorRank = ROLE_HIERARCHY[currentUser.role] || 0;

  // Filtered permission matrix list
  const filteredMatrixGroups = useMemo(() => {
    if (!matrixSearch.trim()) return PERMISSION_MODULE_GROUPS;
    const q = matrixSearch.toLowerCase();
    return PERMISSION_MODULE_GROUPS.map((group) => ({
      ...group,
      permissions: group.permissions.filter(
        (p) =>
          p.label.toLowerCase().includes(q) ||
          p.key.toLowerCase().includes(q) ||
          p.description.toLowerCase().includes(q)
      ),
    })).filter((group) => group.permissions.length > 0);
  }, [matrixSearch]);

  const allRolesList = Object.keys(ROLE_HIERARCHY) as UserRole[];

  return (
    <div className="space-y-6">
      {/* Top Banner & Header */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs p-5 md:p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-blue-700 to-indigo-600 flex items-center justify-center text-white shadow-md shadow-blue-500/20 shrink-0">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <div>
              <div className="flex items-center gap-2.5 flex-wrap">
                <h1 className="text-xl md:text-2xl font-bold text-slate-900 tracking-tight">
                  Role-Based Access Control (RBAC)
                </h1>
                <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-blue-100 text-blue-800 border border-blue-200">
                  Authoritative Security Engine
                </span>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800">
                  12 Active Roles
                </span>
              </div>
              <p className="text-xs md:text-sm text-slate-500 mt-1 max-w-3xl">
                Inspect and enforce institutional privileges for <strong>RESIDENTIAL PDS PUBLIC SCHOOL SHEOHAR</strong>.
                Role assignments, action-level scopes, and custom delegation rules are synced with MongoDB Atlas with real-time audit logging.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => fetchUsers()}
              disabled={loading}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 transition shadow-2xs"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-blue-600' : ''}`} />
              <span>Refresh Users</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 border-b border-slate-200 mt-6 pt-1">
          <button
            onClick={() => setActiveTab('users')}
            className={`pb-3 px-3 text-xs md:text-sm font-semibold border-b-2 transition-all flex items-center gap-2 ${
              activeTab === 'users'
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>User Accounts & Permissions</span>
            <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] bg-slate-100 text-slate-600">
              {users.length}
            </span>
          </button>

          <button
            onClick={() => setActiveTab('matrix')}
            className={`pb-3 px-3 text-xs md:text-sm font-semibold border-b-2 transition-all flex items-center gap-2 ${
              activeTab === 'matrix'
                ? 'border-blue-600 text-blue-700'
                : 'border-transparent text-slate-500 hover:text-slate-800 hover:border-slate-300'
            }`}
          >
            <Sliders className="w-4 h-4" />
            <span>Role Permission Matrix</span>
            <span className="ml-1 px-1.5 py-0.2 rounded-full text-[10px] bg-slate-100 text-slate-600">
              42 Permissions
            </span>
          </button>
        </div>
      </div>

      {/* Global Feedback Banner */}
      {feedback && (
        <div
          className={`p-4 rounded-xl border flex items-start gap-3 shadow-xs transition-all ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
          )}
          <div className="flex-1 text-xs md:text-sm font-medium">{feedback.message}</div>
          <button
            onClick={() => setFeedback(null)}
            className="text-slate-400 hover:text-slate-600 p-0.5"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* TAB 1: USER ACCOUNTS & PERMISSIONS */}
      {activeTab === 'users' && (
        <div className="space-y-4">
          {/* Search & Filter Toolbar */}
          <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search by name, employee ID, username, or email..."
                className="w-full pl-9 pr-3 py-2 text-xs md:text-sm bg-slate-50 hover:bg-white focus:bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20 focus:border-blue-600 transition"
              />
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 text-xs text-slate-500 shrink-0">
                <Filter className="w-3.5 h-3.5" />
                <span>Filter:</span>
              </div>

              {/* Role filter */}
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              >
                <option value="ALL">All Roles ({allRolesList.length})</option>
                {allRolesList.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]} ({r})
                  </option>
                ))}
              </select>

              {/* Status filter */}
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              >
                <option value="ALL">All Status</option>
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
                <option value="SUSPENDED">Suspended</option>
              </select>
            </div>
          </div>

          {/* Users Table */}
          <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs md:text-sm">
                <thead>
                  <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-600 font-semibold uppercase tracking-wider text-[11px]">
                    <th className="py-3 px-4">User Details</th>
                    <th className="py-3 px-4">System Role</th>
                    <th className="py-3 px-4">Account Status</th>
                    <th className="py-3 px-4">Effective Permissions</th>
                    <th className="py-3 px-4">Authority Rank</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-slate-500">
                        <div className="flex items-center justify-center gap-2">
                          <RefreshCw className="w-4 h-4 animate-spin text-blue-600" />
                          <span>Loading users directory...</span>
                        </div>
                      </td>
                    </tr>
                  ) : users.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-12 text-center text-slate-500">
                        No users matching your filters found.
                      </td>
                    </tr>
                  ) : (
                    users.map((u) => {
                      const roleRank = ROLE_HIERARCHY[u.role as UserRole] || 0;
                      const isSelf = u.id === currentUser.id || u.username === currentUser.username;
                      const canManage = isActorSuperAdmin || (actorRank > roleRank && !isSelf);
                      const totalPermsCount = Array.isArray(u.permissions) ? u.permissions.length : 0;
                      const hasCustom =
                        (Array.isArray(u.customPermissions) && u.customPermissions.length > 0) ||
                        (Array.isArray(u.deniedPermissions) && u.deniedPermissions.length > 0);

                      return (
                        <tr
                          key={u.id}
                          className="hover:bg-blue-50/30 transition-colors group"
                        >
                          {/* User identity */}
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-3">
                              <div className="w-8 h-8 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-700 font-bold shrink-0 text-xs">
                                {u.avatar ? (
                                  <img
                                    src={u.avatar}
                                    alt={u.name}
                                    className="w-full h-full rounded-full object-cover"
                                  />
                                ) : (
                                  (u.name || u.username || 'U').charAt(0).toUpperCase()
                                )}
                              </div>
                              <div>
                                <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                                  <span>{u.name || u.username}</span>
                                  {isSelf && (
                                    <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-blue-100 text-blue-800">
                                      You
                                    </span>
                                  )}
                                </div>
                                <div className="text-[11px] text-slate-500 flex items-center gap-2">
                                  <span>@{u.username}</span>
                                  {u.employeeId && <span>• ID: {u.employeeId}</span>}
                                  {u.email && <span className="hidden sm:inline">• {u.email}</span>}
                                </div>
                              </div>
                            </div>
                          </td>

                          {/* Role Badge */}
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center px-2.5 py-1 rounded-md text-xs font-semibold ${
                                u.role === 'SUPER_ADMIN'
                                  ? 'bg-purple-100 text-purple-800 border border-purple-200'
                                  : u.role === 'SCHOOL_ADMIN'
                                  ? 'bg-blue-100 text-blue-800 border border-blue-200'
                                  : u.role === 'PRINCIPAL' || u.role === 'VICE_PRINCIPAL'
                                  ? 'bg-indigo-100 text-indigo-800 border border-indigo-200'
                                  : u.role === 'ACCOUNTANT'
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                  : u.role === 'HR_STAFF'
                                  ? 'bg-amber-100 text-amber-800 border border-amber-200'
                                  : u.role === 'TEACHER'
                                  ? 'bg-cyan-100 text-cyan-800 border border-cyan-200'
                                  : 'bg-slate-100 text-slate-800 border border-slate-200'
                              }`}
                            >
                              {ROLE_LABELS[u.role as UserRole] || u.role}
                            </span>
                          </td>

                          {/* Status */}
                          <td className="py-3 px-4">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold ${
                                u.status === 'ACTIVE'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-slate-100 text-slate-600 border border-slate-200'
                              }`}
                            >
                              <span
                                className={`w-1.5 h-1.5 rounded-full ${
                                  u.status === 'ACTIVE' ? 'bg-emerald-500' : 'bg-slate-400'
                                }`}
                              />
                              {u.status}
                            </span>
                          </td>

                          {/* Permissions Count */}
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-slate-800">
                                {totalPermsCount} / 42
                              </span>
                              {hasCustom && (
                                <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                                  Custom Overrides
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Hierarchy Rank */}
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-1.5 text-xs text-slate-600">
                              <Key className="w-3 h-3 text-slate-400" />
                              <span className="font-mono font-semibold">Tier {roleRank}</span>
                            </div>
                          </td>

                          {/* Actions */}
                          <td className="py-3 px-4 text-right">
                            <button
                              onClick={() => handleOpenEdit(u)}
                              className={`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold rounded-lg transition shadow-2xs ${
                                canManage
                                  ? 'bg-blue-50 text-blue-700 hover:bg-blue-600 hover:text-white border border-blue-200'
                                  : 'bg-slate-100 text-slate-500 hover:bg-slate-200 border border-slate-200'
                              }`}
                            >
                              <Sliders className="w-3.5 h-3.5" />
                              <span>{canManage ? 'Configure' : 'View Permissions'}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: ROLE PERMISSION MATRIX */}
      {activeTab === 'matrix' && (
        <div className="space-y-4">
          {/* Matrix Header & Controls */}
          <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
            <div className="relative flex-1 min-w-[240px]">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={matrixSearch}
                onChange={(e) => setMatrixSearch(e.target.value)}
                placeholder="Search permission by name or key (e.g. students.view, fees.refund)..."
                className="w-full pl-9 pr-3 py-2 text-xs md:text-sm bg-slate-50 hover:bg-white focus:bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="text-xs text-slate-500 shrink-0">Filter Target Role:</span>
              <select
                value={matrixRoleFilter}
                onChange={(e) => setMatrixRoleFilter(e.target.value as any)}
                className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-lg text-slate-700 font-medium focus:outline-none focus:ring-2 focus:ring-blue-500/20"
              >
                <option value="ALL">All 12 Roles Matrix</option>
                {allRolesList.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Matrix Table */}
          <div className="bg-white rounded-xl border border-slate-200/80 shadow-xs overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-200 text-slate-700">
                    <th className="py-3 px-4 font-bold min-w-[260px] sticky left-0 bg-slate-100 z-10">
                      Module & Permission Name
                    </th>
                    {(matrixRoleFilter === 'ALL' ? allRolesList : [matrixRoleFilter]).map((role) => (
                      <th
                        key={role}
                        className="py-3 px-2 font-semibold text-center text-[11px] whitespace-nowrap min-w-[90px]"
                      >
                        <div className="font-bold text-slate-900">{role.replace(/_/g, ' ')}</div>
                        <div className="text-[10px] text-slate-500">Tier {ROLE_HIERARCHY[role]}</div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {filteredMatrixGroups.map((group) => {
                    const isExpanded = expandedModules.has(group.moduleId);

                    return (
                      <React.Fragment key={group.moduleId}>
                        {/* Module header row */}
                        <tr
                          onClick={() => toggleModuleCollapse(group.moduleId)}
                          className="bg-slate-50 border-y border-slate-200/80 hover:bg-slate-100/80 cursor-pointer font-bold text-slate-800 transition"
                        >
                          <td
                            colSpan={
                              (matrixRoleFilter === 'ALL' ? allRolesList.length : 1) + 1
                            }
                            className="py-2.5 px-4 sticky left-0 bg-slate-50 z-10"
                          >
                            <div className="flex items-center gap-2">
                              {isExpanded ? (
                                <ChevronDown className="w-4 h-4 text-slate-500" />
                              ) : (
                                <ChevronRight className="w-4 h-4 text-slate-500" />
                              )}
                              <span>{group.moduleName}</span>
                              <span className="text-slate-400 font-normal text-[11px]">
                                ({group.permissions.length} actions) — {group.description}
                              </span>
                            </div>
                          </td>
                        </tr>

                        {/* Module permissions */}
                        {isExpanded &&
                          group.permissions.map((perm) => (
                            <tr
                              key={perm.key}
                              className="border-b border-slate-100 hover:bg-blue-50/20 transition-colors"
                            >
                              <td className="py-2.5 px-4 sticky left-0 bg-white z-10 border-r border-slate-100">
                                <div className="flex items-start gap-2">
                                  <div>
                                    <div className="font-medium text-slate-900 flex items-center gap-1.5">
                                      <span>{perm.label}</span>
                                      {perm.isSensitive && (
                                        <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-rose-100 text-rose-800">
                                          Sensitive
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[10px] text-slate-500 font-mono">
                                      {perm.key}
                                    </div>
                                    <div className="text-[11px] text-slate-500 mt-0.5">
                                      {perm.description}
                                    </div>
                                  </div>
                                </div>
                              </td>

                              {/* Role check columns */}
                              {(matrixRoleFilter === 'ALL' ? allRolesList : [matrixRoleFilter]).map(
                                (role) => {
                                  const isAllowed = (
                                    DEFAULT_ROLE_PERMISSIONS[role] || []
                                  ).includes(perm.key);

                                  return (
                                    <td
                                      key={role}
                                      className="py-2.5 px-2 text-center align-middle border-r border-slate-100 last:border-r-0"
                                    >
                                      {isAllowed ? (
                                        <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-emerald-100 text-emerald-700">
                                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                                        </span>
                                      ) : (
                                        <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-slate-100 text-slate-300">
                                          <span className="w-1.5 h-0.5 bg-slate-300 rounded" />
                                        </span>
                                      )}
                                    </td>
                                  );
                                }
                              )}
                            </tr>
                          ))}
                      </React.Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* EDIT MODAL / DRAWER FOR USER PERMISSIONS */}
      {isEditing && selectedUser && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="bg-slate-900 text-white p-5 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-blue-600 flex items-center justify-center text-white font-bold shrink-0">
                  {selectedUser.avatar ? (
                    <img
                      src={selectedUser.avatar}
                      alt={selectedUser.name}
                      className="w-full h-full rounded-xl object-cover"
                    />
                  ) : (
                    (selectedUser.name || 'U').charAt(0).toUpperCase()
                  )}
                </div>
                <div>
                  <h2 className="text-base font-bold text-white flex items-center gap-2">
                    <span>Configure Access: {selectedUser.name}</span>
                    <span className="text-xs font-normal text-blue-200">(@{selectedUser.username})</span>
                  </h2>
                  <p className="text-xs text-slate-300 mt-0.5">
                    Adjust role classification and assign granular module overrides for this account.
                  </p>
                </div>
              </div>

              <button
                onClick={handleCloseEdit}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 md:p-6 overflow-y-auto space-y-6 flex-1 bg-slate-50/50">
              {/* Role Selection & Delegation Safeguards */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-2xs space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">System Role Assignment</h3>
                    <p className="text-xs text-slate-500">
                      Roles provide the baseline template of permissions.
                    </p>
                  </div>

                  {selectedUser.id === currentUser.id && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold bg-amber-100 text-amber-800 border border-amber-200">
                      <Lock className="w-3 h-3" />
                      Self-elevation protected (cannot alter own role)
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-center">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Assigned Role
                    </label>
                    <select
                      value={selectedRole}
                      disabled={selectedUser.id === currentUser.id}
                      onChange={(e) => {
                        const newR = e.target.value as UserRole;
                        const check = canAssignRole(currentUser.role, newR);
                        if (!check.allowed && !isActorSuperAdmin) {
                          alert(check.reason);
                          return;
                        }
                        setSelectedRole(newR);
                      }}
                      className="w-full px-3 py-2 text-xs md:text-sm bg-white border border-slate-300 rounded-lg font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-blue-500/20 disabled:bg-slate-100 disabled:text-slate-500"
                    >
                      {allRolesList.map((r) => {
                        const rank = ROLE_HIERARCHY[r];
                        const canAssign = isActorSuperAdmin || rank < actorRank;
                        return (
                          <option key={r} value={r} disabled={!canAssign}>
                            {ROLE_LABELS[r]} {rank >= actorRank && !isActorSuperAdmin ? '(Insufficient Rank)' : ''}
                          </option>
                        );
                      })}
                    </select>
                  </div>

                  <div className="bg-slate-50 p-3 rounded-lg border border-slate-200 text-xs text-slate-600">
                    <div className="font-semibold text-slate-800 mb-0.5">Role Baseline Info:</div>
                    <div>
                      Default grants: <strong>{(DEFAULT_ROLE_PERMISSIONS[selectedRole] || []).length}</strong> permissions.
                    </div>
                    <div>
                      Authority Rank: <strong>Tier {ROLE_HIERARCHY[selectedRole]}</strong>
                    </div>
                  </div>
                </div>
              </div>

              {/* Granular Permission Matrix */}
              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Module & Action Permissions Matrix</h3>
                    <p className="text-xs text-slate-500">
                      Green indicates granted permissions. Toggle individual items to override role defaults.
                    </p>
                  </div>

                  <button
                    onClick={handleResetAllToRole}
                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg border border-slate-300 hover:bg-slate-100 text-slate-700 transition"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>Reset All to Role Defaults</span>
                  </button>
                </div>

                {/* Modules list */}
                <div className="space-y-3">
                  {PERMISSION_MODULE_GROUPS.map((group) => {
                    const roleDefaults = DEFAULT_ROLE_PERMISSIONS[selectedRole] || [];

                    // Count effective in this module
                    const effectiveCount = group.permissions.filter((p) => {
                      const isDef = roleDefaults.includes(p.key);
                      if (customDenied.has(p.key)) return false;
                      if (customGranted.has(p.key)) return true;
                      return isDef;
                    }).length;

                    return (
                      <div
                        key={group.moduleId}
                        className="bg-white rounded-xl border border-slate-200/80 shadow-2xs overflow-hidden"
                      >
                        {/* Module bar */}
                        <div className="p-3.5 bg-slate-50/80 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-slate-900 text-xs md:text-sm">
                              {group.moduleName}
                            </span>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-800">
                              {effectiveCount} / {group.permissions.length} Active
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleGrantModule(group)}
                              className="text-[11px] font-medium text-blue-600 hover:text-blue-800 underline"
                            >
                              Grant All
                            </button>
                            <span className="text-slate-300">•</span>
                            <button
                              type="button"
                              onClick={() => handleResetModule(group)}
                              className="text-[11px] font-medium text-slate-500 hover:text-slate-700 underline"
                            >
                              Reset
                            </button>
                          </div>
                        </div>

                        {/* Permissions in module */}
                        <div className="divide-y divide-slate-100 p-2">
                          {group.permissions.map((perm) => {
                            const isDefault = roleDefaults.includes(perm.key);
                            const isCustomGranted = customGranted.has(perm.key);
                            const isCustomDenied = customDenied.has(perm.key);

                            const isEffective = (isDefault || isCustomGranted) && !isCustomDenied;

                            return (
                              <div
                                key={perm.key}
                                onClick={() => handleTogglePermission(perm.key)}
                                className={`p-2.5 rounded-lg flex items-center justify-between gap-3 cursor-pointer transition ${
                                  isEffective ? 'bg-emerald-50/40 hover:bg-emerald-50/80' : 'hover:bg-slate-50'
                                }`}
                              >
                                <div className="flex-1">
                                  <div className="flex items-center gap-2">
                                    <span
                                      className={`text-xs font-semibold ${
                                        isEffective ? 'text-slate-900' : 'text-slate-500 line-through'
                                      }`}
                                    >
                                      {perm.label}
                                    </span>
                                    {perm.isSensitive && (
                                      <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-rose-100 text-rose-800">
                                        Sensitive
                                      </span>
                                    )}
                                    {isCustomGranted && (
                                      <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-blue-100 text-blue-800">
                                        Custom Granted
                                      </span>
                                    )}
                                    {isCustomDenied && (
                                      <span className="px-1.5 py-0.2 rounded text-[10px] font-bold bg-rose-100 text-rose-800">
                                        Explicitly Revoked
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-slate-500 mt-0.5">
                                    {perm.description}
                                  </div>
                                </div>

                                <div className="shrink-0">
                                  <div
                                    className={`w-10 h-5.5 rounded-full p-0.5 transition-colors duration-200 ease-in-out relative flex items-center ${
                                      isEffective ? 'bg-emerald-600' : 'bg-slate-300'
                                    }`}
                                  >
                                    <div
                                      className={`w-4.5 h-4.5 rounded-full bg-white shadow-xs transform transition-transform duration-200 ease-in-out ${
                                        isEffective ? 'translate-x-4.5' : 'translate-x-0'
                                      }`}
                                    />
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="bg-white border-t border-slate-200 p-4 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
              <div className="text-xs text-slate-500 flex items-center gap-1.5">
                <Info className="w-4 h-4 text-blue-600 shrink-0" />
                <span>
                  {changesDiff.roleChanged || changesDiff.added.length > 0 || changesDiff.removed.length > 0
                    ? `Changes detected: ${changesDiff.roleChanged ? 'Role updated; ' : ''}${changesDiff.added.length} added, ${changesDiff.removed.length} revoked.`
                    : 'No modifications made.'}
                </span>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                <button
                  type="button"
                  onClick={handleCloseEdit}
                  className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700 transition"
                >
                  Cancel
                </button>

                <button
                  type="button"
                  onClick={() => setConfirmModalOpen(true)}
                  disabled={
                    saving ||
                    (!changesDiff.roleChanged && changesDiff.added.length === 0 && changesDiff.removed.length === 0)
                  }
                  className="px-5 py-2 text-xs font-bold rounded-lg bg-blue-600 hover:bg-blue-700 text-white shadow-sm transition disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1.5"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>Review & Save</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* CONFIRMATION & REVIEW DIALOG */}
      {confirmModalOpen && selectedUser && (
        <div className="fixed inset-0 z-60 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900">Confirm Permission Updates</h3>
                <p className="text-xs text-slate-500">
                  Review the intended modifications before committing to database.
                </p>
              </div>
            </div>

            <div className="bg-slate-50 p-3.5 rounded-xl border border-slate-200 space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-500">Target User:</span>
                <span className="font-bold text-slate-900">{selectedUser.name}</span>
              </div>

              {changesDiff.roleChanged && (
                <div className="flex justify-between items-center bg-blue-50/80 p-2 rounded border border-blue-200">
                  <span className="text-blue-800 font-semibold">Role Migration:</span>
                  <span className="font-bold text-blue-900">
                    {selectedUser.role} → {selectedRole}
                  </span>
                </div>
              )}

              {changesDiff.added.length > 0 && (
                <div>
                  <div className="text-emerald-700 font-semibold mb-1">
                    Added Permissions ({changesDiff.added.length}):
                  </div>
                  <div className="text-[11px] font-mono text-emerald-800 max-h-20 overflow-y-auto bg-emerald-50/50 p-1.5 rounded">
                    {changesDiff.added.join(', ')}
                  </div>
                </div>
              )}

              {changesDiff.removed.length > 0 && (
                <div>
                  <div className="text-rose-700 font-semibold mb-1">
                    Revoked Permissions ({changesDiff.removed.length}):
                  </div>
                  <div className="text-[11px] font-mono text-rose-800 max-h-20 overflow-y-auto bg-rose-50/50 p-1.5 rounded">
                    {changesDiff.removed.join(', ')}
                  </div>
                </div>
              )}
            </div>

            <div className="text-[11px] text-slate-500 bg-amber-50 p-2.5 rounded-lg border border-amber-200 text-amber-900">
              ⚡ Changes take effect immediately. All active user sessions will be invalidated and refreshed with updated privileges.
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmModalOpen(false)}
                disabled={saving}
                className="px-3.5 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 hover:bg-slate-50 text-slate-700"
              >
                Go Back
              </button>

              <button
                type="button"
                onClick={handleSaveConfirmed}
                disabled={saving}
                className="px-4 py-1.5 text-xs font-bold rounded-lg bg-blue-600 hover:bg-blue-700 text-white shadow-sm flex items-center gap-1.5"
              >
                {saving && <RefreshCw className="w-3.5 h-3.5 animate-spin" />}
                <span>{saving ? 'Saving...' : 'Authorize & Commit'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
