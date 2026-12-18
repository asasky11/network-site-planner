import React, { useState } from 'react';
import {
  AlertCircle,
  Database,
  KeyRound,
  Lock,
  LogIn,
  ShieldCheck,
  User,
  UserPlus,
} from 'lucide-react';
import { usePlannerStore } from '../store/usePlannerStore';

export const AuthGateModal: React.FC = () => {
  const currentUser = usePlannerStore((s) => s.currentUser);
  const authChecked = usePlannerStore((s) => s.authChecked);
  const workspaceReady = usePlannerStore((s) => s.workspaceReady);
  const bootError = usePlannerStore((s) => s.bootError);
  const authLoading = usePlannerStore((s) => s.authLoading);
  const initializeSession = usePlannerStore((s) => s.initializeSession);
  const loginUser = usePlannerStore((s) => s.loginUser);
  const registerUser = usePlannerStore((s) => s.registerUser);
  const logoutUser = usePlannerStore((s) => s.logoutUser);

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!authChecked || (currentUser && !workspaceReady)) {
    return (
      <div
        dir="rtl"
        className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-100 p-4 text-black"
      >
        <div className="flex max-w-md flex-col items-center gap-3 rounded-2xl border border-slate-300 bg-white px-6 py-5 text-center shadow-lg">
          <div className="flex items-center gap-3">
            <Database className="h-5 w-5 animate-pulse text-sky-700 shrink-0" />
            <span className="text-sm font-bold text-black">
              {bootError
                ? 'تعذر تحميل بيانات المنصة من الخادم'
                : currentUser
                ? 'جارٍ تحميل المخططات والكيان النشط من قاعدة البيانات...'
                : 'جارٍ الاتصال بقاعدة بيانات SQLite والتحقق من الجلسة...'}
            </span>
          </div>
          {bootError && (
            <>
              <div className="w-full rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-bold text-rose-900">
                {bootError}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={authLoading}
                  onClick={() => void initializeSession()}
                  className="rounded-xl bg-sky-700 px-4 py-2 text-xs font-extrabold text-white hover:bg-sky-800 disabled:opacity-50 cursor-pointer"
                >
                  إعادة المحاولة
                </button>
                <button
                  type="button"
                  onClick={() => void logoutUser()}
                  className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-black hover:bg-slate-100 cursor-pointer"
                >
                  تسجيل الخروج
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    );
  }

  if (currentUser) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    try {
      if (mode === 'login') {
        await loginUser(username, password);
      } else {
        await registerUser(username, fullName, password);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إتمام العملية');
    }
  };

  const quickLogin = async (u: string, p: string) => {
    setErrorMsg(null);
    setUsername(u);
    setPassword(p);
    try {
      await loginUser(u, p);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تسجيل الدخول');
    }
  };

  return (
    <div
      dir="rtl"
      className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-slate-100 p-4 text-black"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl border border-slate-300 bg-white shadow-2xl">
        {/* Header */}
        <div className="border-b border-slate-200 bg-slate-50 px-6 py-5">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-sky-700 text-white shadow-xs">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg font-extrabold text-black tracking-tight">
                بلان ارت
              </h1>
              <p className="mt-0.5 text-xs font-bold text-sky-900">
                منصة المخطط الهندسي للشبكات ومسح الشبكات
              </p>
            </div>
          </div>

          <div className="mt-3 flex items-center gap-2 rounded-lg border border-sky-200 bg-sky-50/90 px-3 py-1.5 text-[11px] font-extrabold text-sky-950">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-sky-700" />
            <span>تطوير المنصة لشرطة منطقة المدينة المنورة</span>
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 rounded-xl border border-slate-200 bg-white p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setErrorMsg(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition cursor-pointer ${
                mode === 'login' ? 'bg-sky-700 text-white' : 'text-black hover:bg-slate-100'
              }`}
            >
              <LogIn className="h-3.5 w-3.5" />
              <span>تسجيل الدخول</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setErrorMsg(null);
              }}
              className={`flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-bold transition cursor-pointer ${
                mode === 'register' ? 'bg-sky-700 text-white' : 'text-black hover:bg-slate-100'
              }`}
            >
              <UserPlus className="h-3.5 w-3.5" />
              <span>تسجيل مستخدم جديد</span>
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {errorMsg && (
            <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2.5 text-xs font-bold text-rose-900">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
              <span>{errorMsg}</span>
            </div>
          )}

          {mode === 'register' && (
            <div>
              <label className="mb-1 block text-xs font-bold text-black">الاسم الكامل</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="مثال: م. محمد القحطاني"
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm font-semibold text-black placeholder:text-neutral-700 focus:border-sky-600 focus:bg-white focus:outline-none"
              />
            </div>
          )}

          <div>
            <label className="mb-1 flex items-center gap-1 text-xs font-bold text-black">
              <User className="h-3.5 w-3.5 text-sky-700" />
              <span>اسم المستخدم</span>
            </label>
            <input
              type="text"
              required
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="admin أو user"
              className="font-mono-tech w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm font-bold text-black placeholder:text-neutral-700 focus:border-sky-600 focus:bg-white focus:outline-none"
            />
          </div>

          <div>
            <label className="mb-1 flex items-center gap-1 text-xs font-bold text-black">
              <Lock className="h-3.5 w-3.5 text-sky-700" />
              <span>كلمة المرور</span>
            </label>
            <input
              type="password"
              required
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••"
              className="font-mono-tech w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2.5 text-sm font-bold text-black placeholder:text-neutral-700 focus:border-sky-600 focus:bg-white focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={authLoading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-sky-700 py-2.5 text-sm font-bold text-white shadow-sm hover:bg-sky-800 disabled:opacity-60 transition cursor-pointer"
          >
            <KeyRound className="h-4 w-4" />
            <span>
              {authLoading
                ? 'جارٍ التحقق...'
                : mode === 'login'
                ? 'دخول إلى النظام'
                : 'إنشاء حساب بدور مستخدم (User)'}
            </span>
          </button>

          {/* Seeded Role Quick Access */}
          <div className="space-y-2 border-t border-slate-200 pt-4">
            <div className="text-[11px] font-bold text-neutral-800">
              الحسابات الافتراضية المخزنة في قاعدة بيانات SQLite:
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={authLoading}
                onClick={() => quickLogin('admin', 'admin123')}
                className="rounded-xl border border-sky-300 bg-sky-50/70 p-2.5 text-right hover:bg-sky-100 transition cursor-pointer"
              >
                <div className="text-xs font-extrabold text-black">مدير النظام (Admin)</div>
                <div className="font-mono-tech mt-0.5 text-[10px] font-semibold text-neutral-800">
                  admin / admin123
                </div>
              </button>
              <button
                type="button"
                disabled={authLoading}
                onClick={() => quickLogin('user', 'user123')}
                className="rounded-xl border border-slate-300 bg-slate-50 p-2.5 text-right hover:bg-slate-100 transition cursor-pointer"
              >
                <div className="text-xs font-extrabold text-black">مستخدم (User)</div>
                <div className="font-mono-tech mt-0.5 text-[10px] font-semibold text-neutral-800">
                  user / user123
                </div>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
