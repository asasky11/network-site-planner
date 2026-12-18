import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Building2,
  Check,
  Database,
  GripHorizontal,
  KeyRound,
  LogOut,
  Plus,
  RotateCcw,
  Shield,
  ShieldAlert,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { adminApi, workspaceApi } from '../services/api';
import { useDraggableWindow } from '../hooks/useDraggableWindow';
import { usePlannerStore, userHasPermission } from '../store/usePlannerStore';
import {
  AuditLogEntry,
  AuthUser,
  PermissionCode,
  PermissionDefinition,
  RoleDefinition,
  SavedEntitySummary,
  UserRole,
} from '../types/network';

export const AdminPanelModal: React.FC = () => {
  const isOpen = usePlannerStore((s) => s.isAdminPanelOpen);
  const setAdminPanelOpen = usePlannerStore((s) => s.setAdminPanelOpen);
  const currentUser = usePlannerStore((s) => s.currentUser);
  const activeEntityId = usePlannerStore((s) => s.activeEntityId);
  const loadWorkspaceSnapshot = usePlannerStore((s) => s.loadWorkspaceSnapshot);
  const refreshCurrentUser = usePlannerStore((s) => s.refreshCurrentUser);
  const logoutUser = usePlannerStore((s) => s.logoutUser);

  const isAdmin = userHasPermission(currentUser, 'users:manage');
  const { windowRef, windowStyle, dragHandleProps, isMoved, resetPosition } = useDraggableWindow({
    padding: 12,
    storageKey: 'netplan-modal-pos-admin',
    activeKey: isOpen,
  });

  const [tab, setTab] = useState<'users' | 'roles' | 'entities' | 'audit'>('users');
  const [users, setUsers] = useState<AuthUser[]>([]);
  const [roles, setRoles] = useState<RoleDefinition[]>([]);
  const [allPermissions, setAllPermissions] = useState<PermissionDefinition[]>([]);
  const [entities, setEntities] = useState<SavedEntitySummary[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Create user form state
  const [newUsername, setNewUsername] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState<UserRole>('user');

  const loadAllAdminData = useCallback(async () => {
    setErrorMsg(null);
    try {
      const entityRes = await workspaceApi.listEntities();
      setEntities(entityRes.entities);
      if (isAdmin) {
        const [usersRes, rolesRes, auditRes] = await Promise.all([
          adminApi.listUsers(),
          adminApi.getRoles(),
          adminApi.getAuditLogs(),
        ]);
        setUsers(usersRes.users);
        setRoles(rolesRes.roles);
        setAllPermissions(rolesRes.allPermissions);
        setAuditLogs(auditRes.logs);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تحميل بيانات الإدارة');
    }
  }, [isAdmin]);

  useEffect(() => {
    if (!isOpen) return;
    setTab(isAdmin ? 'users' : 'entities');
    void loadAllAdminData();
  }, [isAdmin, isOpen, loadAllAdminData]);

  if (!isOpen || !currentUser) return null;

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      await adminApi.createUser({
        username: newUsername,
        fullName: newFullName,
        password: newPassword,
        role: newRole,
      });
      setNewUsername('');
      setNewFullName('');
      setNewPassword('');
      setStatusMsg('تم إنشاء المستخدم وحفظه في قاعدة البيانات SQLite.');
      await loadAllAdminData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'فشل إنشاء المستخدم');
    }
  };

  const handleToggleUserActive = async (target: AuthUser) => {
    setErrorMsg(null);
    try {
      await adminApi.updateUser(target.id, { isActive: !target.isActive });
      await loadAllAdminData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تحديث حالة المستخدم');
    }
  };

  const handleChangeUserRole = async (target: AuthUser, role: UserRole) => {
    setErrorMsg(null);
    try {
      await adminApi.updateUser(target.id, { role });
      await loadAllAdminData();
      if (target.id === currentUser.id) {
        await refreshCurrentUser();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تغيير الدور');
    }
  };

  const handleDeleteUser = async (target: AuthUser) => {
    setErrorMsg(null);
    try {
      await adminApi.deleteUser(target.id);
      await loadAllAdminData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر حذف المستخدم');
    }
  };

  const handleTogglePermission = async (roleDef: RoleDefinition, permCode: PermissionCode) => {
    setErrorMsg(null);
    const has = roleDef.permissions.includes(permCode);
    const nextPerms = has
      ? roleDef.permissions.filter((p) => p !== permCode)
      : [...roleDef.permissions, permCode];
    try {
      const updated = await adminApi.updateRolePermissions(roleDef.name, nextPerms);
      setRoles(updated.roles);
      setStatusMsg(`تم تحديث صلاحيات دور (${roleDef.name}) في قاعدة البيانات.`);
      await refreshCurrentUser();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تحديث الصلاحيات');
    }
  };

  const handleLoadEntity = async (entityId: string) => {
    setErrorMsg(null);
    try {
      await usePlannerStore.getState().flushAutoSaveNow();
      const { workspace } = await workspaceApi.activateEntity(entityId);
      loadWorkspaceSnapshot(workspace);
      setAdminPanelOpen(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تحميل الكيان');
    }
  };

  const handleDeleteEntity = async (entityId: string) => {
    setErrorMsg(null);
    try {
      const res = await workspaceApi.deleteEntity(entityId);
      setEntities(res.entities);
      loadWorkspaceSnapshot(res.workspace);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر حذف الكيان');
    }
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs text-black"
    >
      <div
        ref={windowRef}
        style={windowStyle}
        className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-2xl"
      >
        {/* Header */}
        <div
          {...dragHandleProps}
          className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-slate-50 px-6 py-4"
        >
          <div className="flex items-center gap-3">
            <GripHorizontal className="h-4 w-4 text-slate-400 shrink-0" aria-hidden="true" />
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-700 text-white">
              <Database className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-extrabold text-black">
                {isAdmin
                  ? 'إدارة قاعدة البيانات (SQLite) والأدوار والصلاحيات'
                  : 'صلاحيات الحساب والكيانات المحفوظة في SQLite'}
              </h2>
              <p className="text-xs font-medium text-neutral-800">
                الحساب الحالي: <span className="font-bold text-black">{currentUser.fullName}</span>{' '}
                (<span className="font-mono-tech">{currentUser.role}</span>)
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isMoved && (
              <button
                type="button"
                onClick={resetPosition}
                title="استعادة الموضع الافتراضي للنافذة"
                className="rounded-xl p-2 text-sky-700 hover:bg-sky-50 cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            )}
            <button
              type="button"
              onClick={() => void logoutUser()}
              className="flex items-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-3 py-1.5 text-xs font-bold text-rose-800 hover:bg-rose-100 transition cursor-pointer"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>تسجيل الخروج</span>
            </button>
            <button
              type="button"
              onClick={() => setAdminPanelOpen(false)}
              className="rounded-xl p-2 text-black hover:bg-slate-200/70 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap gap-1.5 border-b border-slate-200 bg-white px-6 py-2.5 text-xs font-bold">
          {isAdmin && (
            <>
              <button
                type="button"
                onClick={() => setTab('users')}
                className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 cursor-pointer ${
                  tab === 'users' ? 'bg-sky-700 text-white' : 'bg-slate-100 text-black hover:bg-slate-200'
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span>المستخدمون ({users.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setTab('roles')}
                className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 cursor-pointer ${
                  tab === 'roles' ? 'bg-sky-700 text-white' : 'bg-slate-100 text-black hover:bg-slate-200'
                }`}
              >
                <KeyRound className="h-3.5 w-3.5" />
                <span>الأدوار والصلاحيات (Admin / User)</span>
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setTab('entities')}
            className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 cursor-pointer ${
              tab === 'entities' ? 'bg-sky-700 text-white' : 'bg-slate-100 text-black hover:bg-slate-200'
            }`}
          >
            <Building2 className="h-3.5 w-3.5" />
            <span>الكيانات المحفوظة ({entities.length})</span>
          </button>

          {isAdmin && (
            <button
              type="button"
              onClick={() => setTab('audit')}
              className={`flex items-center gap-1.5 rounded-xl px-3 py-1.5 cursor-pointer ${
                tab === 'audit' ? 'bg-sky-700 text-white' : 'bg-slate-100 text-black hover:bg-slate-200'
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              <span>سجل العمليات</span>
            </button>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-6">
          {errorMsg && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-bold text-rose-900">
              {errorMsg}
            </div>
          )}
          {statusMsg && (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-bold text-emerald-900">
              {statusMsg}
            </div>
          )}

          {!isAdmin && (
            <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3.5 text-xs">
              <div className="flex items-center gap-1.5 font-extrabold text-black">
                <Shield className="h-4 w-4 text-sky-700" />
                <span>صلاحيات حسابك ({currentUser.roleDisplayName}):</span>
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {currentUser.permissions.map((perm) => (
                  <span
                    key={perm}
                    className="font-mono-tech rounded-lg border border-sky-300 bg-white px-2.5 py-1 text-[11px] font-bold text-black"
                  >
                    {perm}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* TAB 1: USERS MANAGEMENT */}
          {tab === 'users' && isAdmin && (
            <div className="space-y-4">
              <form
                onSubmit={handleCreateUser}
                className="grid gap-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-5"
              >
                <input
                  type="text"
                  required
                  value={newUsername}
                  onChange={(e) => setNewUsername(e.target.value)}
                  placeholder="اسم المستخدم"
                  className="font-mono-tech rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-black placeholder:text-neutral-600 focus:border-sky-600 focus:outline-none"
                />
                <input
                  type="text"
                  required
                  value={newFullName}
                  onChange={(e) => setNewFullName(e.target.value)}
                  placeholder="الاسم الكامل"
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-black placeholder:text-neutral-600 focus:border-sky-600 focus:outline-none"
                />
                <input
                  type="password"
                  required
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="كلمة المرور (4+)"
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-black placeholder:text-neutral-600 focus:border-sky-600 focus:outline-none"
                />
                <select
                  value={newRole}
                  onChange={(e) => setNewRole(e.target.value as UserRole)}
                  className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-black focus:border-sky-600 focus:outline-none"
                >
                  <option value="user">user (مستخدم)</option>
                  <option value="admin">admin (مدير)</option>
                </select>
                <button
                  type="submit"
                  className="flex items-center justify-center gap-1 rounded-xl bg-sky-700 px-3 py-2 text-xs font-bold text-white hover:bg-sky-800 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>إضافة مستخدم</span>
                </button>
              </form>

              <div className="overflow-hidden rounded-xl border border-slate-300">
                <table className="w-full text-right text-xs">
                  <thead className="border-b border-slate-300 bg-slate-100 text-black">
                    <tr>
                      <th className="px-4 py-2.5 font-extrabold">المستخدم</th>
                      <th className="px-4 py-2.5 font-extrabold">الاسم الكامل</th>
                      <th className="px-4 py-2.5 font-extrabold">الدور</th>
                      <th className="px-4 py-2.5 font-extrabold">الحالة</th>
                      <th className="px-4 py-2.5 text-center font-extrabold">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200 bg-white text-black">
                    {users.map((u) => (
                      <tr key={u.id} className="hover:bg-slate-50">
                        <td className="font-mono-tech px-4 py-2.5 font-bold">{u.username}</td>
                        <td className="px-4 py-2.5 font-semibold">{u.fullName}</td>
                        <td className="px-4 py-2.5">
                          <select
                            value={u.role}
                            onChange={(e) => handleChangeUserRole(u, e.target.value as UserRole)}
                            className="font-mono-tech rounded-lg border border-slate-300 bg-white px-2 py-1 text-xs font-bold text-black"
                          >
                            <option value="admin">admin</option>
                            <option value="user">user</option>
                          </select>
                        </td>
                        <td className="px-4 py-2.5">
                          <button
                            type="button"
                            onClick={() => handleToggleUserActive(u)}
                            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold cursor-pointer ${
                              u.isActive
                                ? 'border border-emerald-300 bg-emerald-50 text-emerald-900'
                                : 'border border-rose-300 bg-rose-50 text-rose-900'
                            }`}
                          >
                            {u.isActive ? 'نشط' : 'موقوف'}
                          </button>
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          <button
                            type="button"
                            disabled={u.id === currentUser.id}
                            onClick={() => handleDeleteUser(u)}
                            title={u.id === currentUser.id ? 'الحساب الحالي' : 'حذف المستخدم'}
                            className="rounded-lg p-1.5 text-rose-700 hover:bg-rose-50 disabled:opacity-30 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 2: ROLES & PERMISSIONS */}
          {tab === 'roles' && isAdmin && (
            <div className="grid gap-4 md:grid-cols-2">
              {roles.map((roleDef) => (
                <div
                  key={roleDef.id}
                  className="rounded-2xl border border-slate-300 bg-slate-50/70 p-4 space-y-3"
                >
                  <div className="flex items-start justify-between border-b border-slate-200 pb-2.5">
                    <div>
                      <div className="flex items-center gap-1.5 text-sm font-extrabold text-black">
                        {roleDef.name === 'admin' ? (
                          <ShieldAlert className="h-4 w-4 text-sky-700" />
                        ) : (
                          <Shield className="h-4 w-4 text-emerald-700" />
                        )}
                        <span>{roleDef.displayName}</span>
                      </div>
                      <p className="mt-0.5 text-[11px] text-neutral-800">{roleDef.description}</p>
                    </div>
                  </div>

                  <div className="space-y-2">
                    {allPermissions.map((perm) => {
                      const enabled = roleDef.permissions.includes(perm.code);
                      const isLocked = roleDef.name === 'admin' && perm.code === 'users:manage';
                      return (
                        <button
                          key={perm.code}
                          type="button"
                          disabled={isLocked}
                          onClick={() => handleTogglePermission(roleDef, perm.code)}
                          className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-right text-xs transition ${
                            enabled
                              ? 'border-sky-300 bg-white font-bold text-black'
                              : 'border-slate-200 bg-slate-100/70 font-medium text-neutral-800'
                          } ${isLocked ? 'opacity-70 cursor-not-allowed' : 'hover:border-sky-500 cursor-pointer'}`}
                        >
                          <div>
                            <div>{perm.label}</div>
                            <div className="font-mono-tech text-[10px] text-neutral-700">
                              {perm.code}
                            </div>
                          </div>
                          <span
                            className={`flex h-5 w-5 items-center justify-center rounded-md border ${
                              enabled
                                ? 'border-sky-700 bg-sky-700 text-white'
                                : 'border-slate-300 bg-white text-transparent'
                            }`}
                          >
                            <Check className="h-3.5 w-3.5" />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* TAB 3: SAVED ENTITIES IN SQLITE */}
          {tab === 'entities' && (
            <div className="space-y-2.5">
              {entities.length === 0 ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-6 text-center text-xs font-bold text-neutral-800">
                  لا توجد كيانات محفوظة في قاعدة البيانات بعد.
                </div>
              ) : (
                entities.map((ent) => (
                  <div
                    key={ent.id}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 ${
                      ent.id === activeEntityId
                        ? 'border-sky-600 bg-sky-50/70'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2 text-xs font-extrabold text-black">
                        <span>{ent.organizationName}</span>
                        <span>—</span>
                        <span>{ent.facilityName}</span>
                        <span className="font-mono-tech rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px]">
                          {ent.siteCode}
                        </span>
                        {ent.id === activeEntityId && (
                          <span className="rounded-full bg-sky-700 px-2 py-0.5 text-[10px] text-white">
                            نشط حالياً
                          </span>
                        )}
                      </div>
                      <div className="mt-1 text-[11px] font-medium text-neutral-800">
                        {ent.facilityType} • {ent.facilitiesCount} مرافق • {ent.totalFloors} أدوار
                        {ent.city ? ` • ${ent.city}` : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {userHasPermission(currentUser, 'facility:edit') &&
                        ent.id !== activeEntityId && (
                          <button
                            type="button"
                            onClick={() => handleLoadEntity(ent.id)}
                            className="rounded-lg border border-sky-600 bg-sky-700 px-3 py-1.5 text-xs font-bold text-white hover:bg-sky-800 cursor-pointer"
                          >
                            فتح وتفعيل
                          </button>
                        )}
                      {userHasPermission(currentUser, 'facility:delete') && (
                        <button
                          type="button"
                          onClick={() => handleDeleteEntity(ent.id)}
                          className="rounded-lg border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-xs font-bold text-rose-800 hover:bg-rose-100 cursor-pointer"
                        >
                          حذف
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* TAB 4: AUDIT LOG */}
          {tab === 'audit' && isAdmin && (
            <div className="overflow-hidden rounded-xl border border-slate-300">
              <table className="w-full text-right text-xs">
                <thead className="border-b border-slate-300 bg-slate-100 text-black">
                  <tr>
                    <th className="px-3 py-2 font-extrabold">الوقت</th>
                    <th className="px-3 py-2 font-extrabold">المستخدم</th>
                    <th className="px-3 py-2 font-extrabold">العملية</th>
                    <th className="px-3 py-2 font-extrabold">التفاصيل</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 bg-white text-black">
                  {auditLogs.map((log) => (
                    <tr key={log.id} className="hover:bg-slate-50">
                      <td className="font-mono-tech whitespace-nowrap px-3 py-2 text-[10px]">
                        {new Date(log.createdAt).toLocaleString('ar-SA')}
                      </td>
                      <td className="font-mono-tech px-3 py-2 font-bold">{log.username}</td>
                      <td className="font-mono-tech px-3 py-2 font-bold text-sky-800">
                        {log.action}
                      </td>
                      <td className="px-3 py-2 text-[11px]">{log.details}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
