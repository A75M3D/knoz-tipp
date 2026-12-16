import { useEffect, useState } from 'react';
import { Crown, RefreshCw, Save } from 'lucide-react';
import { getLevelLeaders, getStudents, setLevelLeader, type LevelLeader, type StudentRecord } from './lib/firestore';

export default function LeaderboardManager() {
  const [students, setStudents] = useState<StudentRecord[]>([]);
  const [leaders, setLeaders] = useState<LevelLeader[]>([]);
  const [selections, setSelections] = useState<Record<number, string>>({});
  const [scores, setScores] = useState<Record<number, string>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState<number | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = async () => {
    setLoading(true); setError('');
    try {
      const [studentList, leaderList] = await Promise.all([getStudents(), getLevelLeaders()]);
      setStudents(studentList); setLeaders(leaderList);
      setSelections(Object.fromEntries(leaderList.map(item => [item.academicLevel, item.userId || ''])));
      setScores(Object.fromEntries(leaderList.map(item => [item.academicLevel, String(item.percentage)])));
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذر تحميل بروفات الدفعة.'); }
    finally { setLoading(false); }
  };
  useEffect(() => { void load(); }, []);

  const save = async (level: number) => {
    setSaving(level); setMessage(''); setError('');
    try {
      const student = students.find(item => item.id === selections[level]) || null;
      await setLevelLeader(level, student, Number(scores[level] || 0));
      setMessage(`تم تعيين بروف الدفعة للمستوى ${level} وتحديثه للعامة فوراً.`);
      await load();
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذر حفظ بروف الدفعة.'); }
    finally { setSaving(null); }
  };

  return <div className="rounded-2xl border border-[#efd27c] bg-gradient-to-br from-[#fffdf5] to-white p-5 shadow-soft">
    <div className="mb-4 flex items-start justify-between gap-3"><div><span className="text-xs font-bold text-[#a8750a]">إدارة المنافسة</span><h2 className="mt-1 flex items-center gap-2 font-display text-lg"><Crown className="text-[#c99d28]" size={21}/>تعيين بروفات الدفعة</h2><p className="mt-1 text-xs leading-6 text-slate-500">اختر طالباً لكل مستوى واكتب نسبته. سيظهر التعيين مباشرة في الصفحة العامة لكل الزوار.</p></div><button type="button" onClick={() => void load()} disabled={loading} className="rounded-xl border border-[#efd27c] p-2 text-[#a8750a] disabled:opacity-50" aria-label="تحديث بروفات الدفعة"><RefreshCw size={16} className={loading ? 'animate-spin' : ''}/></button></div>
    {error && <p className="mb-3 rounded-xl bg-[#fff0ed] p-3 text-xs text-[#c85f50]" role="alert">{error}</p>}
    {message && <p className="mb-3 rounded-xl bg-mint p-3 text-xs text-deep" role="status">{message}</p>}
    {loading ? <p className="rounded-xl bg-white p-4 text-sm text-slate-500">جارٍ تحميل الطلاب...</p> : <div className="grid gap-3 md:grid-cols-2">
      {Array.from({ length: 6 }, (_, index) => index + 1).map(level => <div key={level} className="rounded-2xl border border-[#f0e1ad] bg-white p-3">
        <label className="block text-xs font-bold text-deep">المستوى {level}<select value={selections[level] || ''} onChange={event => setSelections(current => ({ ...current, [level]: event.target.value }))} className="mt-2 w-full rounded-xl border border-[#e4eef0] bg-white p-3 text-sm"><option value="">لا يوجد تعيين</option>{students.filter(student => student.academicLevel === level || selections[level] === student.id).map(student => <option key={student.id} value={student.id}>{student.name} — {student.email}</option>)}</select></label>
        <div className="mt-2 flex items-end gap-2"><label className="flex-1 text-xs font-bold">النسبة العامة<input type="number" min="0" max="100" value={scores[level] || ''} onChange={event => setScores(current => ({ ...current, [level]: event.target.value }))} placeholder="مثال: 95" className="mt-1 w-full rounded-xl border border-[#e4eef0] p-3 text-sm"/></label><button type="button" onClick={() => void save(level)} disabled={saving === level} className="flex items-center gap-1 rounded-xl bg-teal px-3 py-3 text-xs font-bold text-white disabled:opacity-50"><Save size={14}/>{saving === level ? 'جارٍ الحفظ' : 'حفظ'}</button></div>
      </div>)}
    </div>}
  </div>;
}
