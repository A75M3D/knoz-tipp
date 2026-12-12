import { useState } from 'react';
import { ArrowLeft, CheckCircle2, Eye, EyeOff, GraduationCap, KeyRound, Loader2, LockKeyhole, Mail, RefreshCw, ShieldCheck, UserRound } from 'lucide-react';
import { resendVerificationEmail, resetPassword, signIn, signUp, type AppUser } from './lib/auth';

const logo = `${import.meta.env.BASE_URL}icons/file_00000000b41c82109de7acb1d59ebf31.png`;

type Mode = 'login' | 'signup' | 'forgot';

export default function AuthPanel({ onSuccess, onBack }: { onSuccess: (user: AppUser) => void; onBack: () => void }) {
  const [mode, setMode] = useState<Mode>('login');
  const [name, setName] = useState('');
  const [academicLevel, setAcademicLevel] = useState(1);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(false);
  const [verificationSent, setVerificationSent] = useState(false);

  const switchMode = (next: Mode) => { setMode(next); setError(''); setNotice(''); setVerificationSent(false); };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault(); setError(''); setNotice(''); setLoading(true);
    try {
      if (mode === 'forgot') { await resetPassword(email); setNotice('تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدك الإلكتروني.'); return; }
      if (mode === 'signup') { await signUp(name, email, password, academicLevel); setVerificationSent(true); return; }
      onSuccess(await signIn(email, password));
    } catch (err) { setError(err instanceof Error ? err.message : 'حدث خطأ، حاول مرة أخرى.'); }
    finally { setLoading(false); }
  };

  if (verificationSent) return <section className="mx-auto flex min-h-[calc(100vh-150px)] max-w-md items-center justify-center py-10"><div className="w-full animate-[auth-in_.55s_ease-out] overflow-hidden rounded-[32px] border border-[#dcefee] bg-white shadow-[0_20px_60px_rgba(8,127,140,.15)]"><AuthHeader title="تحقق من بريدك الإلكتروني" subtitle="خطوة واحدة لإكمال إنشاء حسابك في منصة كنوز طب."/><div className="p-6 text-center md:p-8"><div className="relative mx-auto grid h-24 w-24 place-items-center rounded-3xl bg-[#e7f6f3] text-teal shadow-[0_0_0_10px_#f4fbfa]"><Mail size={40}/><CheckCircle2 className="absolute -right-2 -top-2 rounded-full bg-white text-[#d6a72b]" size={27}/></div><p className="mt-7 text-sm leading-8 text-slate-500">أرسلنا رسالة تأكيد إلى <b className="text-deep">{email}</b>. افتح الرسالة واضغط الرابط، ثم ارجع وسجّل الدخول.</p><div className="mt-6 grid gap-3"><button onClick={() => switchMode('login')} className="rounded-xl bg-teal py-3.5 text-sm font-bold text-white">الانتقال إلى تسجيل الدخول</button><button disabled={loading} onClick={async () => { setLoading(true); setError(''); try { await resendVerificationEmail(); setNotice('تم إرسال رسالة تأكيد جديدة.'); } catch (err) { setError(err instanceof Error ? err.message : 'تعذر إعادة الإرسال.'); } finally { setLoading(false); } }} className="flex items-center justify-center gap-2 rounded-xl border border-[#b7deda] py-3 text-sm font-bold text-teal disabled:opacity-60">{loading ? <Loader2 className="animate-spin" size={17}/> : <RefreshCw size={17}/>}إعادة إرسال رسالة التأكيد</button></div>{(notice || error) && <p className={`mt-4 rounded-xl p-3 text-xs ${error ? 'bg-[#fff0ed] text-[#c95f4a]' : 'bg-mint text-deep'}`}>{error || notice}</p>}</div></div></section>;

  return <section className="mx-auto flex min-h-[calc(100vh-150px)] max-w-md items-center justify-center py-10"><div className="w-full animate-[auth-in_.55s_ease-out] overflow-hidden rounded-[32px] border border-[#dcefee] bg-white shadow-[0_20px_60px_rgba(8,127,140,.15)]"><AuthHeader title={mode === 'login' ? 'تسجيل الدخول' : mode === 'signup' ? 'إنشاء حساب جديد' : 'استعادة كلمة المرور'} subtitle={mode === 'login' ? 'أهلاً بك مجدداً في منصة كنوز طب.' : mode === 'signup' ? 'أنشئ حسابك وابدأ رحلتك التعليمية.' : 'سنرسل لك رابطاً آمناً إلى بريدك الإلكتروني.'}/><form onSubmit={submit} className="space-y-4 p-6 md:p-8">
    {mode === 'signup' && <><Field icon={<UserRound size={16}/>} value={name} onChange={setName} placeholder="الاسم الكامل"/><label className="flex items-center gap-2 rounded-xl border border-[#e4eef0] p-3 text-sm outline-none focus-within:border-teal"><GraduationCap size={16}/><select value={academicLevel} onChange={e => setAcademicLevel(Number(e.target.value))} className="w-full bg-transparent outline-none">{[1, 2, 3, 4, 5, 6].map(level => <option key={level} value={level}>المستوى الأكاديمي {level}</option>)}</select></label></>}
    <Field icon={<Mail size={16}/>} type="email" value={email} onChange={setEmail} placeholder="البريد الإلكتروني"/>
    {mode !== 'forgot' && <div className="relative"><Field icon={<KeyRound size={16}/>} type={show ? 'text' : 'password'} value={password} onChange={setPassword} placeholder="كلمة المرور"/><button type="button" aria-label={show ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'} onClick={() => setShow(!show)} className="absolute left-3 top-3 text-slate-400">{show ? <EyeOff size={17}/> : <Eye size={17}/>}</button></div>}
    {notice && <p className="rounded-xl bg-mint p-3 text-xs leading-6 text-deep">{notice}</p>}{error && <p className="rounded-xl bg-[#fff0ed] p-3 text-xs leading-6 text-[#c95f4a]">{error}</p>}
    <button disabled={loading} className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal py-3.5 text-sm font-bold text-white disabled:opacity-60">{loading ? <Loader2 className="animate-spin" size={18}/> : <LockKeyhole size={17}/>} {mode === 'login' ? 'تسجيل الدخول' : mode === 'signup' ? 'إنشاء الحساب' : 'إرسال رابط الاستعادة'}</button>
    {mode === 'login' && <button type="button" onClick={() => switchMode('forgot')} className="w-full text-center text-xs font-bold text-slate-500">هل نسيت كلمة المرور؟</button>}
    <button type="button" onClick={() => switchMode(mode === 'login' ? 'signup' : 'login')} className="w-full text-center text-xs font-bold text-teal">{mode === 'login' ? 'ليس لديك حساب؟ أنشئ حساباً جديداً' : 'لديك حساب بالفعل؟ سجّل دخولك'}</button>
    <button type="button" onClick={onBack} className="flex w-full items-center justify-center gap-1 py-2 text-xs font-bold text-slate-500"><ArrowLeft size={15}/>العودة للتطبيق</button>
  </form></div></section>;
}

function AuthHeader({ title, subtitle }: { title: string; subtitle: string }) { return <div className="relative overflow-hidden bg-gradient-to-br from-[#087f8c] to-[#075665] px-6 py-7 text-center text-white md:px-8"><div className="absolute -left-12 -top-16 h-44 w-44 animate-[spin_12s_linear_infinite] rounded-full border border-dashed border-white/25"/><div className="absolute -bottom-14 -right-10 h-36 w-36 animate-[spin_16s_linear_infinite_reverse] rounded-full border border-dotted border-[#f2d27b]/50"/><img src={logo} alt="شعار منصة كنوز طب" className="relative mx-auto h-28 w-28 animate-[float_4s_ease-in-out_infinite] rounded-[28px] bg-white p-3 object-contain shadow-[0_10px_30px_rgba(0,0,0,.16)]"/><div className="relative mt-4 flex items-center justify-center gap-2 text-xs font-bold text-white/75"><ShieldCheck size={15}/>منصة كنوز طب</div><h1 className="relative mt-3 font-display text-2xl">{title}</h1><p className="relative mt-2 text-xs leading-6 text-white/75">{subtitle}</p></div>; }
function Field({ icon, value, onChange, placeholder, type = 'text' }: { icon: React.ReactNode; value: string; onChange: (value: string) => void; placeholder: string; type?: string }) { return <label className="flex items-center gap-2 rounded-xl border border-[#e4eef0] bg-[#fbfdfd] p-3 text-slate-400 transition focus-within:border-teal focus-within:shadow-[0_0_0_4px_#e7f6f3]"><span>{icon}</span><input required type={type} value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder} className="w-full bg-transparent text-sm text-ink outline-none placeholder:text-slate-400"/></label>; }
