import { useEffect, useMemo, useState } from 'react';
import { CheckCircle2, FileText, Loader2, LockKeyhole, Play, Plus, RefreshCw, Trash2, UploadCloud, X } from 'lucide-react';
import { extractPdfText } from './lib/pdfText';
import { generateExamFromText, type GeneratedExam } from './lib/aiExam';
import { getCurrentUserIdToken } from './lib/auth';
import type { Difficulty, ExamRecord } from './lib/examDomain';

type UploadItem = { id: string; file: File; status: 'READY' | 'PROCESSING' | 'DONE' | 'ERROR'; message?: string };
const labels: Record<Difficulty, string> = { easy: 'سهل', medium: 'متوسط', hard: 'صعب' };

async function adminRequest(path: string, init?: RequestInit) {
  const token = await getCurrentUserIdToken();
  const response = await fetch(path, { ...init, headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...(init?.headers || {}) } });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || 'تعذر تنفيذ العملية.');
  return payload;
}

export default function AdvancedExamManager() {
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [uploads, setUploads] = useState<UploadItem[]>([]);
  const [exams, setExams] = useState<ExamRecord[]>([]);
  const [remaining, setRemaining] = useState(10);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const activeCount = useMemo(() => exams.filter(exam => exam.status === 'ACTIVE' || exam.published).length, [exams]);

  const refresh = async () => { try { const payload = await adminRequest('/api/admin-exams'); setExams(payload.exams || []); } catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذر تحميل الامتحانات.'); } };
  useEffect(() => { void refresh(); }, []);

  const addFiles = (files: FileList | null) => {
    if (!files?.length) return;
    setError('');
    const available = Math.max(0, Math.min(10 - uploads.length, remaining));
    const selected = Array.from(files).slice(0, available);
    const invalid = selected.find(file => !file.name.toLowerCase().endsWith('.pdf') || file.type && file.type !== 'application/pdf' || file.size > 25 * 1024 * 1024);
    if (invalid) return setError('يجب اختيار ملفات PDF فقط، وبحجم أقصى 25MB للملف.');
    setUploads(current => [...current, ...selected.map(file => ({ id: `${file.name}-${file.size}-${file.lastModified}`, file, status: 'READY' as const }))]);
    if (files.length > available) setMessage(`تمت إضافة ${available} ملفات فقط وفق الحد المتاح.`);
  };

  const processOne = async (item: UploadItem) => {
    setUploads(current => current.map(value => value.id === item.id ? { ...value, status: 'PROCESSING' } : value));
    try {
      const registered = await adminRequest('/api/admin-exams', { method: 'POST', body: JSON.stringify({ action: 'register-upload', fileName: item.file.name }) });
      setRemaining(Number(registered.remaining ?? Math.max(0, remaining - 1)));
      const extracted = await extractPdfText(item.file);
      const generated = await generateExamFromText(extracted.text, 10, difficulty, 'admin') as GeneratedExam;
      const created = await adminRequest('/api/admin-exams', { method: 'POST', body: JSON.stringify({ action: 'create', title: item.file.name.replace(/\.pdf$/i, ''), sourceFileName: item.file.name, documentId: registered.uploadId, difficulty, questions: generated.questions }) });
      setUploads(current => current.map(value => value.id === item.id ? { ...value, status: 'DONE', message: `تم إنشاء المسودة ${created.id}` } : value));
      await refresh();
    } catch (cause) { setUploads(current => current.map(value => value.id === item.id ? { ...value, status: 'ERROR', message: cause instanceof Error ? cause.message : 'فشل المعالجة.' } : value)); }
  };

  const processAll = async () => { setLoading(true); setError(''); for (const item of uploads.filter(value => value.status === 'READY')) await processOne(item); setLoading(false); setMessage('اكتملت معالجة الملفات المتاحة.'); };
  const action = async (examId: string, next: 'publish' | 'unpublish' | 'delete') => { try { await adminRequest('/api/admin-exams', { method: 'POST', body: JSON.stringify({ action: next, examId }) }); setMessage(next === 'publish' ? 'تم نشر الامتحان كاختبار عام للمشتركين.' : next === 'unpublish' ? 'تم إيقاف نشر الامتحان.' : 'تم حذف المسودة.'); await refresh(); } catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذر تنفيذ العملية.'); } };

  return <div className="space-y-5">
    <div className="grid gap-4 md:grid-cols-4"><Metric label="الامتحانات الكلية" value={exams.length}/><Metric label="الاختبارات العامة" value={activeCount}/><Metric label="رفع اليوم المتاح" value={`${remaining}/10`}/><Metric label="الحالة" value="مؤمّنة"/></div>
    <div className="rounded-2xl border border-[#dcefee] bg-white p-5 shadow-soft"><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-display text-xl">توليد امتحان من PDF</h2><p className="mt-1 text-xs leading-6 text-slate-500">كل ملف ينتج امتحاناً مستقلاً؛ لا يتم خلط المحتوى بين الملفات. الحد 10 ملفات متحرك خلال 24 ساعة.</p></div><span className="flex items-center gap-1 rounded-full bg-mint px-3 py-1 text-xs font-bold text-teal"><LockKeyhole size={14}/>صلاحية المشرف مطلوبة</span></div><div className="mb-4 grid gap-3 sm:grid-cols-[1fr_auto]"><label className="text-xs font-bold">مستوى الصعوبة<select value={difficulty} onChange={event => setDifficulty(event.target.value as Difficulty)} className="mt-1 block w-full rounded-xl border border-[#e4eef0] p-3 text-sm"><option value="easy">سهل</option><option value="medium">متوسط</option><option value="hard">صعب</option></select></label><label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed border-teal px-4 py-3 text-xs font-bold text-teal"><UploadCloud size={18}/>إضافة ملفات PDF<input type="file" accept="application/pdf,.pdf" multiple className="hidden" onChange={event => { addFiles(event.target.files); event.currentTarget.value = ''; }}/></label></div>{uploads.length > 0 && <div className="space-y-2">{uploads.map(item => <div key={item.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-[#e4eef0] p-3"><FileText className="text-teal" size={18}/><div className="min-w-0 flex-1"><b className="block truncate text-sm">{item.file.name}</b><small className="text-xs text-slate-500">{(item.file.size / 1024 / 1024).toFixed(1)}MB • {item.status === 'PROCESSING' ? 'جارٍ التحليل...' : item.status === 'DONE' ? item.message : item.status === 'ERROR' ? item.message : 'جاهز للمعالجة'}</small></div>{item.status === 'PROCESSING' ? <Loader2 className="animate-spin text-teal" size={18}/> : item.status === 'DONE' ? <CheckCircle2 className="text-teal" size={18}/> : <button onClick={() => setUploads(current => current.filter(value => value.id !== item.id))} className="rounded-lg p-2 text-slate-400 hover:bg-slate-50"><X size={16}/></button>}</div>)}</div>}<button disabled={loading || !uploads.some(item => item.status === 'READY')} onClick={() => void processAll()} className="mt-4 flex items-center justify-center gap-2 rounded-xl bg-teal px-5 py-3 text-sm font-bold text-white disabled:opacity-50"><Play size={16}/>توليد الامتحانات من الملفات</button></div>
    {(message || error) && <div className={`flex items-center gap-2 rounded-xl p-3 text-xs ${error ? 'bg-[#fff0ed] text-[#c85f50]' : 'bg-mint text-deep'}`}>{error ? <Trash2 size={16}/> : <CheckCircle2 size={16}/>}<span>{error || message}</span><button onClick={() => { setError(''); setMessage(''); }} className="mr-auto"><X size={15}/></button></div>}
    <div className="rounded-2xl border border-[#dcefee] bg-white p-5 shadow-soft"><div className="mb-4 flex items-center justify-between"><div><h2 className="font-display text-xl">إدارة الامتحانات العامة</h2><p className="text-xs text-slate-500">المسودات لا تظهر للطلاب. النشر ينشئ سجلاً واحداً authoritative للمشتركين.</p></div><button onClick={() => void refresh()} className="rounded-xl border border-[#e4eef0] p-2 text-teal"><RefreshCw size={16}/></button></div>{exams.length === 0 ? <p className="rounded-xl bg-[#f8fbfb] p-5 text-center text-sm text-slate-500">لا توجد امتحانات مولدة بعد.</p> : <div className="space-y-2">{exams.map(exam => <div key={exam.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-[#e4eef0] p-4"><FileText className="text-teal" size={20}/><div className="min-w-0 flex-1"><b className="block truncate text-sm">{exam.title}</b><small className="text-xs text-slate-500">{labels[exam.difficulty] || exam.difficulty} • {exam.questionCount || exam.items?.length || 0} سؤال • {exam.status || (exam.published ? 'ACTIVE' : 'DRAFT')}</small></div><div className="flex gap-2">{exam.status !== 'ACTIVE' && !exam.published && <button onClick={() => void action(exam.id, 'publish')} className="rounded-lg bg-teal px-3 py-2 text-xs font-bold text-white">نشر كاختبار عام</button>}{(exam.status === 'ACTIVE' || exam.published) && <button onClick={() => void action(exam.id, 'unpublish')} className="rounded-lg border border-[#e4eef0] px-3 py-2 text-xs font-bold text-slate-600">إيقاف النشر</button>}{exam.status === 'DRAFT' && <button onClick={() => void action(exam.id, 'delete')} className="rounded-lg border border-red-100 px-3 py-2 text-xs font-bold text-red-500"><Trash2 size={14}/></button>}</div></div>)}</div>}</div>
  </div>;
}
function Metric({ label, value }: { label: string; value: string | number }) { return <div className="rounded-2xl border border-[#dcefee] bg-white p-4 shadow-soft"><small className="text-xs text-slate-500">{label}</small><strong className="mt-1 block font-display text-2xl text-teal">{value}</strong></div>; }
