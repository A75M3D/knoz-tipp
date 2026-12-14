import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, Eye, FileText, History, Loader2, LockKeyhole, Play, RefreshCw, Trash2, UploadCloud, X } from 'lucide-react';
import { extractPdfText } from './lib/pdfText';
import { generateExamFromText, type GeneratedExam, type GeneratedExamQuestion } from './lib/aiExam';
import { getCurrentUserIdToken } from './lib/auth';
import type { Difficulty, ExamRecord } from './lib/examDomain';

type UploadItem = { id: string; file: File; status: 'READY' | 'PROCESSING' | 'DONE' | 'ERROR'; message?: string; uploadId?: string };
const MAX_ADMIN_FILES = 10;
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
  const [activeId, setActiveId] = useState<string | null>(null);
  const [remaining, setRemaining] = useState(MAX_ADMIN_FILES);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const active = exams.find(exam => exam.id === activeId) || null;
  const readyCount = useMemo(() => uploads.filter(item => item.status === 'READY').length, [uploads]);

  const refresh = async () => { try { const payload = await adminRequest('/api/admin-exams'); setExams(payload.exams || []); } catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذر تحميل الامتحانات.'); } };
  useEffect(() => { void refresh(); }, []);

  const addFiles = (files: FileList | null) => {
    if (!files?.length) return;
    setError('');
    const available = Math.max(0, Math.min(MAX_ADMIN_FILES - uploads.length, remaining));
    const selected = Array.from(files).slice(0, available);
    const invalid = selected.find(file => !file.name.toLowerCase().endsWith('.pdf') || (file.type && file.type !== 'application/pdf') || file.size > 25 * 1024 * 1024);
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
      setUploads(current => current.map(value => value.id === item.id ? { ...value, status: 'DONE', uploadId: registered.uploadId, message: `تم إنشاء المسودة ${created.id}` } : value));
      await refresh();
    } catch (cause) { setUploads(current => current.map(value => value.id === item.id ? { ...value, status: 'ERROR', message: cause instanceof Error ? cause.message : 'فشل التحليل.' } : value)); }
  };

  const processAll = async () => { setLoading(true); setError(''); for (const item of uploads.filter(value => value.status === 'READY')) await processOne(item); setLoading(false); setMessage('اكتملت معالجة الملفات المتاحة.'); };
  const removeUpload = async (item: UploadItem) => { try { if (item.uploadId) await adminRequest('/api/admin-exams', { method: 'POST', body: JSON.stringify({ action: 'delete-upload', uploadId: item.uploadId }) }); setUploads(current => current.filter(value => value.id !== item.id)); setMessage('تم حذف ملف PDF من قائمة المنصة.'); } catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذر حذف ملف PDF.'); } };
  const action = async (examId: string, next: 'publish' | 'unpublish' | 'delete') => { if (next === 'delete' && !window.confirm('هل تريد حذف هذا الاختبار؟ سيتم إخفاؤه عن الطلاب مع الحفاظ على السجل التاريخي.')) return; try { await adminRequest('/api/admin-exams', { method: 'POST', body: JSON.stringify({ action: next, examId }) }); setMessage(next === 'publish' ? 'تم نشر الامتحان بنجاح.' : next === 'unpublish' ? 'تم إيقاف الامتحان بنجاح.' : 'تم حذف الامتحان بنجاح.'); await refresh(); } catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذر تنفيذ العملية.'); } };
  const download = async (answerKey: boolean) => {
    if (!active) return;
    const mod = await import('html2pdf.js'); const pdf = (mod as any).default || mod;
    const items = active.items || [];
    const html = `<div dir="rtl" style="font-family:Arial;padding:28px;color:#173f4a"><h1>كنوز طب — ${answerKey ? 'مفتاح الإجابة' : 'الامتحان'}</h1><p>${escapeHtml(active.title)} • ${labels[active.difficulty]}</p>${items.map((question, index) => `<div style="margin:18px 0;border-bottom:1px solid #dcefee;padding-bottom:12px"><b>${index + 1}. ${escapeHtml(question.text)}</b>${answerKey ? `<p>الإجابة الصحيحة: ${question.correct.map(answer => escapeHtml(question.options[answer] || '')).join('، ')}</p><p>${escapeHtml(question.explanation || '')}</p>` : `<ol>${question.options.map(option => `<li>${escapeHtml(option)}</li>`).join('')}</ol>`}</div>`).join('')}</div>`;
    await pdf().set({ margin: 0, filename: `${active.title}-${answerKey ? 'answer-key' : 'exam'}.pdf`, html2canvas: { scale: 2 }, jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' } }).from(html).save();
  };

  return <section className="space-y-5">
    <div className="mb-5"><span className="text-xs font-bold text-teal">نظام امتحانات الأدمن</span><h1 className="mt-1 font-display text-2xl">اختبارات PDF المتقدمة</h1><p className="mt-2 text-sm leading-7 text-slate-500">نفس تجربة «اختباراتي» مع صلاحيات المشرف: كل ملف ينتج اختباراً مستقلاً، ويمكن مراجعته ونشره للمشتركين.</p></div>
    <div className="rounded-3xl border border-[#dcefee] bg-white p-5 shadow-soft md:p-7"><div className="mb-4 grid gap-3 sm:grid-cols-[1fr_auto]"><label className="text-xs font-bold">الصعوبة<select value={difficulty} onChange={event => setDifficulty(event.target.value as Difficulty)} className="mt-1 block w-full rounded-xl border border-[#e4eef0] p-3 text-sm"><option value="easy">سهل</option><option value="medium">متوسط</option><option value="hard">صعب</option></select></label><div className="flex items-end justify-end text-xs text-slate-500"><LockKeyhole size={15} className="ml-1 text-teal"/>للأدمن حتى {MAX_ADMIN_FILES} ملفات يومياً • المتبقي {remaining}</div></div><label className="flex min-h-44 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed border-[#b7deda] bg-[#f8ffff] p-5 text-center transition hover:border-teal"><input type="file" multiple accept="application/pdf,.pdf" className="hidden" disabled={loading || remaining === 0} onChange={event => { addFiles(event.target.files); event.currentTarget.value = ''; }}/>{loading ? <Loader2 className="animate-spin text-teal" size={34}/> : <UploadCloud className="text-teal" size={34}/>}<b className="mt-3 text-sm">{loading ? 'جارٍ تجهيز الاختبارات...' : 'رفع ملفات PDF'}</b><small className="mt-1 text-xs text-slate-500">حتى 25MB للملف • الملفات المستقلة لا تختلط</small></label></div>
    {(message || error) && <div className={`flex items-start gap-2 rounded-xl p-3 text-xs leading-6 ${error ? 'bg-[#fff0ed] text-[#c85f50]' : 'bg-mint text-deep'}`}>{error ? <AlertTriangle size={17}/> : <CheckCircle2 size={17}/>}<span>{error || message}</span><button className="mr-auto" onClick={() => { setError(''); setMessage(''); }}><X size={15}/></button></div>}
    {uploads.length > 0 && <div className="space-y-2">{uploads.map(item => <div key={item.id} className="flex flex-wrap items-center gap-3 rounded-2xl border border-[#e4eef0] bg-white p-4"><FileText className="text-teal" size={20}/><div className="min-w-0 flex-1"><b className="block truncate text-sm">{item.file.name}</b><small className="text-xs text-slate-500">{(item.file.size / 1024 / 1024).toFixed(1)}MB • {item.status === 'PROCESSING' ? 'جارٍ التوليد...' : item.status === 'DONE' ? item.message : item.status === 'ERROR' ? item.message : 'جاهز'}</small></div>{item.status === 'PROCESSING' ? <Loader2 className="animate-spin text-teal" size={18}/> : <><button onClick={() => void removeUpload(item)} className="rounded-lg p-2 text-[#c95f4a]" aria-label="حذف ملف PDF"><Trash2 size={16}/></button>{item.status === 'DONE' && <CheckCircle2 className="text-teal" size={18}/>}</>}</div>)}</div>}
    {readyCount > 0 && <button disabled={loading} onClick={() => void processAll()} className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal py-3.5 text-sm font-bold text-white disabled:opacity-50"><Play size={17}/>توليد الاختبارات ({readyCount})</button>}
    <div className="rounded-3xl border border-[#e4eef0] bg-white p-5 shadow-soft"><div className="mb-4 flex items-center justify-between"><div><h2 className="flex items-center gap-2 font-display text-xl"><History size={20} className="text-teal"/>الاختبارات المولدة</h2><p className="mt-1 text-xs text-slate-500">اضغط على أي اختبار لمراجعة الأسئلة والإجابات قبل النشر.</p></div><button onClick={() => void refresh()} className="rounded-xl border border-[#e4eef0] p-2 text-teal"><RefreshCw size={16}/></button></div>{exams.length === 0 ? <p className="rounded-xl bg-[#f8fbfb] p-5 text-center text-sm text-slate-500">لا توجد اختبارات مولدة بعد.</p> : <div className="grid gap-3 md:grid-cols-2">{exams.map(exam => <button key={exam.id} onClick={() => setActiveId(exam.id)} className={`rounded-2xl border p-4 text-right ${activeId === exam.id ? 'border-teal bg-mint' : 'border-[#e4eef0] bg-white'}`}><FileText className="text-teal" size={20}/><b className="mt-2 block truncate text-sm">{exam.title}</b><small className="text-xs text-slate-500">{labels[exam.difficulty]} • {exam.questionCount || exam.items?.length || 0} أسئلة • {exam.status || (exam.published ? 'ACTIVE' : 'DRAFT')}</small></button>)}</div>}</div>
    {active && <div className="rounded-3xl border border-[#e4eef0] bg-white p-5 shadow-soft"><div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div><span className="text-xs font-bold text-teal">معاينة الأدمن</span><h2 className="font-display text-xl">{active.title}</h2><small className="text-xs text-slate-500">الإجابات الصحيحة ظاهرة للمراجعة فقط • الحالة: {active.status || 'DRAFT'}</small></div><div className="flex flex-wrap gap-2"><button onClick={() => void download(false)} className="flex items-center gap-1 rounded-xl border border-teal px-3 py-2 text-xs font-bold text-teal"><Download size={14}/>الامتحان PDF</button><button onClick={() => void download(true)} className="flex items-center gap-1 rounded-xl border border-teal px-3 py-2 text-xs font-bold text-teal"><Download size={14}/>مفتاح الإجابة</button>{active.status === 'DRAFT' && <button onClick={() => void action(active.id, 'publish')} className="flex items-center gap-1 rounded-xl bg-teal px-3 py-2 text-xs font-bold text-white"><Play size={14}/>نشر عام</button>}{active.status === 'ACTIVE' && <button onClick={() => void action(active.id, 'unpublish')} className="rounded-xl border border-[#e4eef0] px-3 py-2 text-xs font-bold text-slate-600">إيقاف النشر</button>}{active.status === 'DRAFT' && <button onClick={() => void action(active.id, 'delete')} className="rounded-xl border border-red-100 p-2 text-red-500"><Trash2 size={14}/></button>}</div></div><div className="space-y-4">{(active.items || []).map((question, index) => <AdminQuestion key={`${active.id}-${index}`} question={question} index={index}/>)}</div></div>}
  </section>;
}
function AdminQuestion({ question, index }: { question: GeneratedExamQuestion; index: number }) { const answerText = question.correct.map(answer => question.options[answer] || '').join('، '); return <fieldset className="rounded-2xl border border-[#e4eef0] p-4"><legend className="px-2 text-sm font-bold">{index + 1}. {question.text} <small className="mr-1 text-teal">({question.type === 'multiple' ? 'اختيارات متعددة' : question.type === 'true-false' ? 'صح أو خطأ' : 'اختيار واحد'})</small></legend><div className="mt-3 grid gap-2 md:grid-cols-2">{question.options.map((option, optionIndex) => <div key={optionIndex} className={`rounded-xl border p-3 text-sm ${question.correct.includes(optionIndex) ? 'border-teal bg-mint font-bold text-deep' : 'border-[#e4eef0]'}`}>{question.correct.includes(optionIndex) ? '✓ ' : ''}{option}</div>)}</div><p className="mt-3 rounded-xl bg-[#f8fbfb] p-3 text-xs text-slate-600"><b>الإجابة الصحيحة:</b> {answerText || 'غير محددة'}{question.explanation ? ` — ${question.explanation}` : ''}</p></fieldset>; }
function escapeHtml(value: string) { return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[character] || character)); }
