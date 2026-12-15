import { useEffect, useState } from 'react';
import { CheckCircle2, Edit3, ExternalLink, Link2, Loader2, Plus, Trash2, X } from 'lucide-react';
import { createExternalExam, deleteExternalExam, getAdminExternalExams, updateExternalExam, type ExternalExamInput, type ExternalExamRecord } from './lib/firestore';
import { safeExternalExamUrl } from './lib/externalExam';

const emptyForm: ExternalExamInput = { title: '', description: '', url: '', academicLevel: 1, published: true };

export default function ExternalExamManager() {
  const [items, setItems] = useState<ExternalExamRecord[]>([]);
  const [form, setForm] = useState<ExternalExamInput>(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const load = async () => { setLoading(true); setError(''); try { setItems(await getAdminExternalExams()); } catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذر تحميل امتحانات الروابط.'); } finally { setLoading(false); } };
  useEffect(() => { void load(); }, []);
  const reset = () => { setEditingId(null); setForm(emptyForm); };
  const save = async (event: React.FormEvent) => {
    event.preventDefault(); setError(''); setMessage('');
    if (!form.title.trim()) return setError('اكتب عنوان الامتحان.');
    const url = safeExternalExamUrl(form.url);
    if (!url) return setError('أدخل رابط HTTPS صالحاً للامتحان.');
    setSaving(true);
    try { const input = { ...form, title: form.title.trim(), description: form.description.trim(), url }; if (editingId) await updateExternalExam(editingId, input); else await createExternalExam(input); await load(); reset(); setMessage(editingId ? 'تم تحديث رابط الامتحان.' : 'تمت إضافة رابط الامتحان ونشره.'); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذر حفظ رابط الامتحان.'); }
    finally { setSaving(false); }
  };
  const edit = (item: ExternalExamRecord) => { setEditingId(item.id); setForm({ title: item.title, description: item.description, url: item.url, academicLevel: item.academicLevel, published: item.published }); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  const remove = async (item: ExternalExamRecord) => { if (!window.confirm(`حذف امتحان «${item.title}»؟`)) return; setSaving(true); try { await deleteExternalExam(item.id); setItems(current => current.filter(value => value.id !== item.id)); setMessage('تم حذف رابط الامتحان.'); if (editingId === item.id) reset(); } catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذر حذف رابط الامتحان.'); } finally { setSaving(false); } };

  return <div className="space-y-5">
    <form onSubmit={save} className="rounded-3xl border border-[#e4eef0] bg-white p-5 shadow-soft md:p-7">
      <div className="mb-5 flex items-start justify-between gap-3"><div><span className="text-xs font-bold text-teal">امتحان خارجي</span><h2 className="mt-1 font-display text-xl">{editingId ? 'تعديل امتحان رابط' : 'إضافة امتحان كرابط فقط'}</h2><p className="mt-1 text-xs leading-6 text-slate-500">أضف رابط Google Form أو أي نموذج خارجي. لن تُنشأ أسئلة أو نتائج داخل المنصة.</p></div>{editingId && <button type="button" onClick={reset} className="flex items-center gap-1 rounded-xl border border-[#e4eef0] px-3 py-2 text-xs font-bold text-slate-500"><X size={15}/>إلغاء</button>}</div>
      <div className="grid gap-4 md:grid-cols-2"><Field label="عنوان الامتحان *" value={form.title} onChange={value => setForm({ ...form, title: value })} placeholder="مثال: امتحان التشريح الأول"/><Field label="رابط Google Form *" icon={<Link2 size={14}/>} value={form.url} onChange={value => setForm({ ...form, url: value })} placeholder="https://docs.google.com/forms/..."/><label><span className="mb-1 block text-xs font-bold">المستوى الأكاديمي</span><select value={form.academicLevel} onChange={event => setForm({ ...form, academicLevel: Number(event.target.value) })} className="w-full rounded-xl border border-[#e4eef0] bg-white p-3 text-sm">{[1,2,3,4,5,6].map(level => <option key={level} value={level}>المستوى {level}</option>)}</select></label><label className="flex items-center gap-3 rounded-2xl border border-[#b7deda] bg-[#f8ffff] p-3"><input type="checkbox" checked={form.published} onChange={event => setForm({ ...form, published: event.target.checked })} className="h-5 w-5 accent-[#078c97]"/><span className="text-xs font-bold">ظاهر للطلاب<small className="mt-1 block font-normal text-slate-500">زر «ابدأ» يفتح الرابط مباشرة</small></span></label></div>
      <label className="mt-4 block"><span className="mb-1 block text-xs font-bold">وصف مختصر</span><textarea value={form.description} onChange={event => setForm({ ...form, description: event.target.value })} className="min-h-24 w-full rounded-xl border border-[#e4eef0] p-3 text-sm outline-none focus:border-teal" placeholder="تعليمات أو وصف يظهر للطلاب"/></label>
      <button disabled={saving} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-teal py-3.5 text-sm font-bold text-white disabled:opacity-60">{saving ? <Loader2 className="animate-spin" size={17}/> : editingId ? <Edit3 size={17}/> : <Plus size={17}/>} {saving ? 'جارٍ الحفظ...' : editingId ? 'حفظ التعديل' : 'إضافة الامتحان الرابط'}</button>
    </form>
    {(message || error) && <div className={`flex items-center gap-2 rounded-xl p-3 text-xs ${error ? 'bg-[#fff0ed] text-[#c95f4a]' : 'bg-mint text-deep'}`}>{error ? <X size={17}/> : <CheckCircle2 size={17}/>}<span>{error || message}</span></div>}
    <div className="rounded-3xl border border-[#e4eef0] bg-white p-5 shadow-soft"><div className="mb-4 flex items-center justify-between"><div><span className="text-xs font-bold text-teal">روابط الامتحانات</span><h2 className="font-display text-lg">الامتحانات الخارجية المضافة</h2></div><button onClick={() => void load()} className="rounded-xl border border-[#e4eef0] px-3 py-2 text-xs font-bold text-teal">تحديث</button></div>{loading ? <p className="rounded-xl bg-[#f8fbfb] p-4 text-sm text-slate-500">جارٍ التحميل...</p> : items.length === 0 ? <p className="rounded-xl bg-[#f8fbfb] p-4 text-sm text-slate-500">لا توجد امتحانات روابط بعد.</p> : <div className="grid gap-3">{items.map(item => <div key={item.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#e4eef0] p-4"><span className="grid h-10 w-10 place-items-center rounded-xl bg-mint text-teal"><ExternalLink size={18}/></span><div className="min-w-0 flex-1"><b className="block truncate text-sm">{item.title}</b><small className="block truncate text-xs text-slate-500">المستوى {item.academicLevel} • {item.published ? 'ظاهر للطلاب' : 'مخفي'} • {item.url}</small></div><button onClick={() => edit(item)} className="rounded-xl bg-[#e7f6f3] p-2 text-teal" aria-label="تعديل"><Edit3 size={15}/></button><button onClick={() => void remove(item)} disabled={saving} className="rounded-xl bg-[#fff0ed] p-2 text-[#c95f4a]" aria-label="حذف"><Trash2 size={15}/></button></div>)}</div>}</div>
  </div>;
}
function Field({ label, value, onChange, placeholder, icon }: { label: string; value: string; onChange: (value: string) => void; placeholder?: string; icon?: React.ReactNode }) { return <label><span className="mb-1 flex items-center gap-1 text-xs font-bold">{icon}{label}</span><input value={value} onChange={event => onChange(event.target.value)} placeholder={placeholder} className="w-full rounded-xl border border-[#e4eef0] p-3 text-sm outline-none focus:border-teal"/></label>; }
