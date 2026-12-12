import { useState } from 'react';
import { ArrowLeft, Eye, EyeOff, KeyRound, Loader2, LockKeyhole, Mail, ShieldCheck } from 'lucide-react';
import { friendlyAuthError, logOut, resetPassword, signIn, type AppUser } from './lib/auth';

type Props = { onBack: () => void; onSuccess: (user: AppUser) => void };

// bg-white / text-ink are remapped by the dark-theme rules in index.css, so inputs stay readable in both themes.
const inputClass =
  'w-full rounded-xl border border-[#e4eef0] bg-white p-3.5 text-sm text-ink outline-none transition placeholder:text-slate-400 focus:border-teal focus:ring-4 focus:ring-teal/15';

export default function AdminAuthGate({ onBack, onSuccess }: Props) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const user = await signIn(email, password);
      if (!user.isAdmin) {
        await logOut();
        throw new Error('هذا الحساب لا يملك صلاحية المشرف.');
      }
      onSuccess(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : friendlyAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const forgot = async () => {
    setError('');
    setInfo('');
    try {
      await resetPassword(email);
      setInfo('أرسلنا رابط إعادة تعيين كلمة المرور. تحقق من الوارد والرسائل غير المرغوب فيها.');
    } catch (err) {
      setError(err instanceof Error ? err.message : friendlyAuthError(err));
    }
  };

  return (
    <section dir="rtl" className="mx-auto flex min-h-[calc(100vh-150px)] max-w-md items-center justify-center px-4 py-10">
      <div className="w-full overflow-hidden rounded-[28px] border border-[#dcefee] bg-white shadow-[0_24px_70px_rgba(8,127,140,.16)]">
        <header className="relative overflow-hidden bg-gradient-to-br from-[#087f8c] via-[#087f8c] to-[#075665] px-7 pb-8 pt-7 text-white">
          <div aria-hidden className="absolute -left-14 -top-16 h-48 w-48 rounded-full border border-dashed border-white/25" />
          <div aria-hidden className="absolute -bottom-20 -right-10 h-44 w-44 rounded-full bg-white/10 blur-2xl" />
          <div className="relative grid h-14 w-14 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/25 backdrop-blur">
            <ShieldCheck size={28} />
          </div>
          <h1 className="relative mt-5 font-display text-2xl font-bold">دخول لوحة الإدارة</h1>
          <p className="relative mt-2 text-xs leading-6 text-white/80">منطقة محمية — هذه الصفحة مخصصة لحساب المشرف فقط.</p>
        </header>

        <form onSubmit={submit} className="space-y-5 p-6 md:p-8">
          <label className="block">
            <span className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-ink"><Mail size={15} />البريد الإلكتروني للمشرف</span>
            <input required type="email" autoComplete="username" inputMode="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="admin@example.com" className={inputClass} />
          </label>

          <label className="block">
            <span className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-ink"><KeyRound size={15} />كلمة مرور المشرف</span>
            <div className="relative">
              <input required minLength={6} type={show ? 'text' : 'password'} autoComplete="current-password" dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="أدخل كلمة المرور" className={`${inputClass} pl-11`} />
              <button type="button" onClick={() => setShow(!show)} aria-label={show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'} className="absolute left-3 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 transition hover:text-teal">
                {show ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </label>

          {error && <p role="alert" className="rounded-xl border border-[#f5d3cb] bg-[#fff0ed] p-3 text-xs leading-6 text-[#c95f4a]">{error}</p>}
          {info && <p role="status" className="rounded-xl border border-[#cfe9e7] bg-[#effafa] p-3 text-xs leading-6 text-[#075665]">{info}</p>}

          <button disabled={loading} className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal py-3.5 text-sm font-bold text-white shadow-lg shadow-teal/25 transition hover:brightness-95 active:scale-[.99] disabled:cursor-not-allowed disabled:opacity-60">
            {loading ? <Loader2 className="animate-spin" size={18} /> : <LockKeyhole size={17} />}
            تسجيل دخول المشرف
          </button>

          <div className="flex items-center justify-between border-t border-[#e4eef0] pt-4">
            <button type="button" onClick={forgot} className="text-xs font-bold text-teal hover:underline">نسيت كلمة المرور؟</button>
            <button type="button" onClick={onBack} className="flex items-center gap-1 text-xs font-bold text-slate-500 hover:text-teal"><ArrowLeft size={15} />العودة للتطبيق</button>
          </div>
        </form>
      </div>
    </section>
  );
}
