import { useEffect, useState } from 'react';
import { CheckCircle2, Clock3, Mail, RefreshCw, Search, UserRound } from 'lucide-react';
import { activateStudentSubscription, getStudentSubscription, getStudents, type StudentRecord } from './lib/firestore';

function remaining(endsAt?: string, now = Date.now()) {
  if (!endsAt) return 'غير مفعل';
  const ms = new Date(endsAt).getTime() - now;
  if (ms <= 0) return 'منتهي';
  return `${Math.floor(ms / 86400000)} يوم و${Math.floor((ms % 86400000) / 3600000)} ساعة`;
}

export default function StudentManager() {
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [months, setMonths] = useState(1);
  const [amount, setAmount] = useState(150);
  const [now, setNow] = useState(Date.now());
  const [active, setActive] = useState<Record<string, { endsAt: string }>>({});
  const [activating, setActivating] = useState<string | null>(null);

  const load = async () => {
    setLoading(true); setError('');
    try {
      const list = await getStudents();
      setStudents(list);
      const subscriptions = await Promise.all(list.map(async student => [student.id, await getStudentSubscription(student.id)] as const));
      setActive(Object.fromEntries(subscriptions.filter(([, sub]) => sub?.endsAt).map(([id, sub]) => [id, { endsAt: String(sub!.endsAt) }])));
    } catch (e) { setError(e instanceof Error ? e.message : 'تعذر تحميل الطلاب. تأكد من صلاحية المشرف.'); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); const timer = window.setInterval(() => setNow(Date.now()), 3600000); return () => window.clearInterval(timer); }, []);

  const activate = async (student: StudentRecord) => {
    setActivating(student.id); setError(''); setNotice('');
    try {
      const sub = await activateStudentSubscription(student.id, student.name, months, amount);
      setActive(prev => ({ ...prev, [student.id]: { endsAt: String(sub.endsAt) } }));
      setNotice(`تم تفعيل اشتراك ${student.name} وإصدار الفاتورة ${sub.invoiceNumber}.`);
    } catch (e) { setError(e instanceof Error ? e.message : 'تعذر تفعيل الاشتراك.'); }
    finally { setActivating(null); }
  };

  const filtered = students.filter(s => `${s.name} ${s.email}`.toLowerCase().includes(query.toLowerCase()));
  return <section className="rounded-3xl border border-[#e4eef0] bg-white p-5 shadow-soft md:p-7">
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3"><div><span className="text-xs font-bold text-teal">إدارة الطلاب</span><h2 className="font-display text-xl">كل الطلاب المسجلين</h2><p className="mt-1 text-xs text-slate-500">التفعيل يحفظ الاشتراك والفاتورة مباشرة في Firestore.</p></div><button onClick={load} disabled={loading} className="flex items-center gap-2 rounded-xl border border-[#dcefee] px-3 py-2 text-xs font-bold text-teal disabled:opacity-50"><RefreshCw size={15} className={loading ? 'animate-spin' : ''}/>تحديث</button></div>
    <div className="mb-5 grid gap-3 rounded-2xl bg-[#f8ffff] p-4 md:grid-cols-[1fr_auto_auto]"><label className="flex items-center gap-2 rounded-xl border border-[#dcefee] bg-white px-3 py-2 text-slate-400"><Search size={16}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="ابحث بالاسم أو البريد" className="w-full bg-transparent text-xs outline-none"/></label><label className="text-xs font-bold">مدة الاشتراك<select value={months} onChange={e => setMonths(Number(e.target.value))} className="mt-1 block rounded-xl border border-[#dcefee] bg-white p-2 text-sm"><option value={1}>شهر</option><option value={3}>3 أشهر</option><option value={6}>6 أشهر</option><option value={12}>سنة</option></select></label><label className="text-xs font-bold">المبلغ SDG<input type="number" min="0" value={amount} onChange={e => setAmount(Number(e.target.value))} className="mt-1 block w-28 rounded-xl border border-[#dcefee] bg-white p-2 text-sm"/></label></div>
    {error && <div className="mb-4 rounded-xl bg-[#fff0ed] p-3 text-xs text-[#c95f4a]">{error}</div>}{notice && <div className="mb-4 flex items-center gap-2 rounded-xl bg-mint p-3 text-xs text-deep"><CheckCircle2 size={16}/>{notice}</div>}
    {loading ? <div className="animate-pulse rounded-xl bg-[#edf5f4] p-8 text-center text-sm">جارٍ تحميل الطلاب...</div> : filtered.length === 0 ? <div className="rounded-xl border border-dashed border-[#dcefee] p-8 text-center text-sm text-slate-500">لا توجد حسابات مطابقة.</div> : <div className="grid gap-3">{filtered.map(student => { const sub = active[student.id]; const busy = activating === student.id; return <div key={student.id} className="grid gap-4 rounded-2xl border border-[#e4eef0] p-4 md:grid-cols-[1.4fr_.7fr_.8fr_auto] md:items-center"><div className="flex items-center gap-3"><div className="grid h-11 w-11 place-items-center rounded-full bg-mint text-teal"><UserRound size={19}/></div><div className="min-w-0"><b className="block truncate text-sm">{student.name}</b><span className="mt-1 flex items-center gap-1 truncate text-[11px] text-slate-500"><Mail size={12}/>{student.email}</span></div></div><div className="text-xs text-slate-500"><b className="block text-deep">المستوى {student.academicLevel}</b><span>التقدم {student.progress}%</span></div><div className="flex items-center gap-2 text-xs"><Clock3 size={16} className="text-teal"/><span className={sub && remaining(sub.endsAt, now) === 'منتهي' ? 'text-[#c95f4a]' : 'text-slate-600'}>{sub ? remaining(sub.endsAt, now) : 'غير مفعل'}</span></div><button onClick={() => activate(student)} disabled={busy} className="flex items-center justify-center gap-2 rounded-xl bg-teal px-3 py-2 text-xs font-bold text-white disabled:cursor-wait disabled:opacity-60">{busy ? <RefreshCw size={15} className="animate-spin"/> : <CheckCircle2 size={15}/>} {busy ? 'جارٍ التفعيل...' : 'تفعيل فوراً'}</button></div>; })}</div>}
  </section>;
}
