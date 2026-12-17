import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileText, History, Loader2, LockKeyhole, RefreshCw, Trash2, UploadCloud } from 'lucide-react';
import { generateExamFromText, type GeneratedExam, type GeneratedExamQuestion, type QuestionType } from './lib/aiExam';
import { extractPdfText } from './lib/pdfText';
import { getStudentPdfExamQuota, type StudentPdfExamQuota } from './lib/firestore';
import { getStoredUser } from './lib/auth';
import { deleteLocalStudentExam, loadLocalStudentExams, privateExamActiveKey, readLocalStudentExam, saveLocalStudentExam, type LocalStudentExam, type PrivatePracticeAttempt } from './lib/privateExamStorage';
import { isSubscriptionWindowActive } from './lib/subscription';
import { selectFilesWithinQuota } from './lib/pdfExamQuota';
import { cancelPdfExamGeneration, getPdfExamGeneration, startPdfExamGeneration, subscribePdfExamGeneration, type PdfExamGenerationState } from './lib/pdfExamGeneration';

const MAX_FILE_SIZE = 25 * 1024 * 1024;
const MAX_FILES = 5;
const PDF_GENERATION_LIMIT = 3;
type Difficulty = 'easy' | 'medium' | 'hard';
type Attempt = PrivatePracticeAttempt;
type ExamDocument = LocalStudentExam;

async function documentId(file: File, ownerUid: string) {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, '0')).join('');
}
function isCorrect(question: GeneratedExamQuestion, answer: number[]) { return question.correct.length === answer.length && question.correct.every(index => answer.includes(index)); }
function scoreFeedback(score: number) {
  if (score < 50) return { animal: '🐶', title: 'لا تحزن، المحاولة الجاية أفضل!', detail: 'راجع الإجابات بهدوء ثم جرّب مرة أخرى.', motion: 'score-pet-cry' };
  if (score < 70) return { animal: '🐻', title: 'قريب جدًا من الممتاز!', detail: 'أنت في الطريق الصحيح، حاول مرة أخرى لتحسّن نتيجتك.', motion: 'score-pet-sad' };
  return { animal: '🐰', title: 'ممتاز! أداء يفرّح!', detail: 'واصل تقدمك وحافظ على هذا المستوى الرائع.', motion: 'score-pet-happy' };
}
function mergeDocuments(existing: ExamDocument[], added: ExamDocument[]) {
  const byId = new Map(existing.map(document => [document.id, document]));
  for (const document of added) byId.set(document.id, document);
  return Array.from(byId.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export default function StudentExamStudio({ subscribed, subscriptionLoading = false, subscriptionStartsAt, subscriptionEndsAt, userUid, academicLevel = 1 }: { subscribed: boolean; subscriptionLoading?: boolean; subscriptionStartsAt?: string; subscriptionEndsAt?: string; userUid?: string; academicLevel?: number }) {
  const ownerUid = userUid || getStoredUser()?.uid || '';
  const fileInput = useRef<HTMLInputElement>(null);
  const [documents, setDocuments] = useState<ExamDocument[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [answers, setAnswers] = useState<number[][]>([]);
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<Attempt | null>(null);
  const [scoreNotice, setScoreNotice] = useState<Attempt | null>(null);
  const [petInteraction, setPetInteraction] = useState(0);
  const [quota, setQuota] = useState<StudentPdfExamQuota | null>(null);
  const [quotaLoading, setQuotaLoading] = useState(false);
  const [subscriptionNow, setSubscriptionNow] = useState(() => Date.now());
  const [generationJob, setGenerationJob] = useState<PdfExamGenerationState | null>(() => ownerUid ? getPdfExamGeneration(ownerUid) : null);
  const active = documents.find(document => document.id === activeId) || null;
  const hasLiveSubscription = () => subscribed && isSubscriptionWindowActive(subscriptionStartsAt, subscriptionEndsAt, Date.now());
  const guardSubscription = (message: string) => {
    if (hasLiveSubscription()) return true;
    setSubscriptionNow(Date.now());
    setQuota(null);
    setError(message);
    return false;
  };
  const subscriptionActiveNow = subscribed && isSubscriptionWindowActive(subscriptionStartsAt, subscriptionEndsAt, subscriptionNow);

  useEffect(() => {
    const refreshClock = () => setSubscriptionNow(Date.now());
    window.addEventListener('focus', refreshClock);
    document.addEventListener('visibilitychange', refreshClock);
    const start = subscriptionStartsAt ? Date.parse(subscriptionStartsAt) : NaN;
    const end = subscriptionEndsAt ? Date.parse(subscriptionEndsAt) : NaN;
    const nextBoundary = Number.isFinite(start) && start > Date.now() ? start : end;
    const timeout = Number.isFinite(nextBoundary) && nextBoundary > Date.now()
      ? window.setTimeout(refreshClock, nextBoundary - Date.now() + 1)
      : undefined;
    return () => {
      window.removeEventListener('focus', refreshClock);
      document.removeEventListener('visibilitychange', refreshClock);
      if (timeout !== undefined) window.clearTimeout(timeout);
    };
  }, [subscriptionStartsAt, subscriptionEndsAt, subscribed]);

  useEffect(() => {
    if (!ownerUid) { setDocuments([]); setActiveId(null); setAnswers([]); setResult(null); setScoreNotice(null); return; }
    const restored = loadLocalStudentExams(localStorage, ownerUid);
    setDocuments(restored);
    const previousId = localStorage.getItem(privateExamActiveKey(ownerUid));
    const restoredActive = restored.find(document => document.id === previousId) || restored[0] || null;
    setActiveId(restoredActive?.id || null);
    setAnswers(restoredActive?.answers || []);
    setResult(restoredActive?.attempts[restoredActive.attempts.length - 1] || null);
    setScoreNotice(null);
  }, [ownerUid]);

  useEffect(() => {
    const syncGeneration = () => {
      const next = ownerUid ? getPdfExamGeneration(ownerUid) : null;
      setGenerationJob(next);
      setLoading(next?.status === 'running');
      if (ownerUid && next?.status !== 'running') setDocuments(loadLocalStudentExams(localStorage, ownerUid));
    };
    syncGeneration();
    return subscribePdfExamGeneration(syncGeneration);
  }, [ownerUid]);

  useEffect(() => {
    if (subscriptionLoading || !ownerUid || !subscriptionActiveNow) { setQuota(null); setQuotaLoading(false); return; }
    let cancelled = false;
    setQuotaLoading(true);
    getStudentPdfExamQuota()
      .then(value => { if (!cancelled) setQuota(value); })
      .catch(cause => { if (!cancelled) setError(cause instanceof Error ? cause.message : 'تعذر التحقق من رصيد المحاولات.'); })
      .finally(() => { if (!cancelled) setQuotaLoading(false); });
    return () => { cancelled = true; };
  }, [subscriptionActiveNow, subscriptionLoading, ownerUid]);




  const refreshQuota = async () => {
    if (!guardSubscription('إنشاء الاختبارات متاح بعد تفعيل اشتراك ساري.')) return;
    try { setQuota(await getStudentPdfExamQuota()); } catch { /* The server-side limit still protects generation. */ }
  };

  const chooseFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setError(''); setMessage(''); setResult(null); setScoreNotice(null);
    if (!ownerUid) return setError('سجّل الدخول بحساب الطالب قبل إنشاء اختبار PDF.');
    if (subscriptionLoading) return setError('جارٍ التحقق من الاشتراك، حاول بعد لحظات.');
    if (!guardSubscription('إنشاء الاختبارات متاح بعد تفعيل اشتراك ساري.')) return;
    if (!quota) return setError('تعذر التحقق من رصيد إنشاء الاختبارات. أعد تحميل الصفحة وحاول مجدداً.');
    if (quota.remaining === 0) return setError('وصلت إلى الحد الأقصى للساعة. تتوفر محاولة جديدة بعد انتهاء نافذة الساعة.');
    const { selected, omitted } = selectFilesWithinQuota(Array.from(files), quota.remaining, MAX_FILES);
    const selectionNotice = omitted > 0 ? `تم اختيار أول ${selected.length} ملف فقط بحسب الرصيد المتبقي والحد الأقصى للساعة.` : '';
    if (selectionNotice) setMessage(selectionNotice);
    if (getPdfExamGeneration(ownerUid)?.status === 'running') return setError('يوجد توليد اختبار قيد التنفيذ. يمكنك إلغاؤه أولاً إذا أردت.');
    if (selected.some(file => (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) || file.size > MAX_FILE_SIZE)) {
      return setError('اختر ملفاً بصيغة PDF وبحجم لا يتجاوز 25 ميجابايت لكل ملف.');
    }
    setLoading(true);
    const generated: ExamDocument[] = [];
    const task = startPdfExamGeneration(ownerUid, selected.length, async ({ update, isCancelled }) => {
      for (const file of selected) {
        if (isCancelled()) throw new Error('تم إلغاء عملية توليد الاختبار.');
        update(generated.length, file.name);
        const id = await documentId(file, ownerUid);
        const stored = readLocalStudentExam(localStorage, ownerUid, id);
        if (stored && stored.exam.difficulty === difficulty) {
          generated.push(stored);
          setDocuments(current => mergeDocuments(current, [stored]));
          update(generated.length, file.name);
          continue;
        }
        const extracted = await extractPdfText(file);
        if (isCancelled()) throw new Error('تم إلغاء عملية توليد الاختبار.');
        const exam: GeneratedExam = await generateExamFromText(extracted.text, 10, difficulty);
        const now = new Date().toISOString();
        const record: ExamDocument = {
          id, ownerUid, name: file.name, size: file.size, exam,
          attempts: stored?.attempts || [], answers: stored?.answers || [],
          createdAt: stored?.createdAt || now, updatedAt: now,
        };
        saveLocalStudentExam(localStorage, record);
        generated.push(record);
        setDocuments(current => mergeDocuments(current, [record]));
        update(generated.length, file.name);
      }
    });
    try {
      await task.promise;
      const finalJob = getPdfExamGeneration(ownerUid);
      if (finalJob?.status === 'cancelled') {
        setMessage('تم إلغاء عملية توليد الاختبار بناءً على طلبك.');
        return;
      }
      if (finalJob?.status === 'failed') throw new Error(finalJob.error || 'تعذر تحليل الملفات وإنشاء الاختبارات.');
      setDocuments(current => mergeDocuments(current, generated));
      const first = generated[0] || null;
      setActiveId(first?.id || null);
      if (first) {
        localStorage.setItem(privateExamActiveKey(ownerUid), first.id);
        setAnswers(first.answers || []);
        setResult(first.attempts[first.attempts.length - 1] || null); setScoreNotice(null);
      } else setAnswers([]);
      setMessage(`${selectionNotice ? `${selectionNotice} ` : ''}تم إنشاء أو استعادة ${generated.length} اختبار مستقل. يمكنك الانتقال بين الصفحات، وستستمر العملية حتى تكتمل أو تلغيها يدوياً.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر تحليل الملفات وإنشاء الاختبارات.');
    } finally {
      await refreshQuota();
      setLoading(false);
    }
  };

  const selectDocument = (document: ExamDocument) => {
    if (!guardSubscription('فتح الاختبارات متاح بعد تفعيل اشتراك ساري.')) return;
    setActiveId(document.id);
    localStorage.setItem(privateExamActiveKey(ownerUid), document.id);
    setAnswers(document.answers || []);
    setResult(document.attempts[document.attempts.length - 1] || null); setScoreNotice(null);
    setError('');
  };

  const setAnswer = (questionIndex: number, optionIndex: number, multiple: boolean) => {
    if (!active || !guardSubscription('الإجابة عن الاختبارات متاحة بعد تفعيل اشتراك ساري.')) return;
    const next = Array.from({ length: active.exam.questions.length }, (_, index) => [...(answers[index] || [])]);
    const current = next[questionIndex] || [];
    next[questionIndex] = multiple
      ? (current.includes(optionIndex) ? current.filter(index => index !== optionIndex) : [...current, optionIndex].sort((a, b) => a - b))
      : [optionIndex];
    const updated = { ...active, answers: next, updatedAt: new Date().toISOString() };
    saveLocalStudentExam(localStorage, updated);
    setDocuments(currentDocuments => currentDocuments.map(document => document.id === active.id ? updated : document));
    setAnswers(next);
  };

  const submitPrivateAttempt = () => {
    if (!guardSubscription('تقديم محاولات الاختبار متاح بعد تفعيل اشتراك ساري.')) return;
    if (!active || Array.from({ length: active.exam.questions.length }, (_, index) => answers[index]).some(answer => !Array.isArray(answer) || !answer.length)) {
      return setError('أجب عن كل الأسئلة قبل إرسال المحاولة.');
    }
    const correct = active.exam.questions.reduce((total, question, index) => total + (isCorrect(question, answers[index]) ? 1 : 0), 0);
    const attempt: Attempt = { score: Math.round((correct / active.exam.questions.length) * 100), answers: answers.map(answer => [...answer]), submittedAt: new Date().toISOString() };
    const updated: ExamDocument = { ...active, answers: [], attempts: [...active.attempts, attempt], updatedAt: new Date().toISOString() };
    saveLocalStudentExam(localStorage, updated);
    setDocuments(current => current.map(document => document.id === active.id ? updated : document));
    setResult(attempt); setScoreNotice(attempt); setAnswers([]); setError(''); setMessage('تم تصحيح المحاولة محلياً. يمكنك مراجعة الإجابات أدناه ثم إعادة المحاولة.');
  };

  const retryAttempt = () => {
    if (!active || !guardSubscription('استئناف التدريب متاح بعد تفعيل اشتراك ساري.')) return;
    const updated = { ...active, answers: [], updatedAt: new Date().toISOString() };
    saveLocalStudentExam(localStorage, updated);
    setDocuments(current => current.map(document => document.id === active.id ? updated : document));
    setAnswers([]);
    setResult(null);
    setScoreNotice(null);
    setError('');
    setMessage('ابدأ محاولة جديدة، وبالتوفيق.');
  };

  const deleteActiveExam = () => {
    if (!active || !window.confirm(`حذف ملف الاختبار «${active.name}» نهائياً؟ سيتم حذف الأسئلة والنتائج المحفوظة على هذا الجهاز ولا يمكن التراجع.`)) return;
    deleteLocalStudentExam(localStorage, ownerUid, active.id);
    if (localStorage.getItem(privateExamActiveKey(ownerUid)) === active.id) localStorage.removeItem(privateExamActiveKey(ownerUid));
    const remaining = documents.filter(document => document.id !== active.id);
    setDocuments(remaining);
    const next = remaining[0] || null;
    setActiveId(next?.id || null);
    if (next) localStorage.setItem(privateExamActiveKey(ownerUid), next.id);
    setAnswers(next?.answers || []);
    setResult(next?.attempts[next.attempts.length - 1] || null);
    setScoreNotice(null);
    setMessage('تم حذف ملف الاختبار ونتائجه نهائياً من هذا الجهاز.');
  };

  const download = async (answerKey = false) => {
    if (!active || !guardSubscription('تنزيل الاختبارات متاح بعد تفعيل اشتراك ساري.')) return;
    const mod = await import('html2pdf.js'); const pdf = (mod as any).default || mod;
    const title = answerKey ? 'مفتاح الإجابة' : 'الامتحان';
    const html = `<div dir="rtl" style="font-family:Arial;padding:28px;color:#173f4a"><h1>كنوز طب — ${title}</h1><p>${escapeHtml(active.name)} • مستوى الصعوبة: ${difficultyLabel(active.exam.difficulty || difficulty)}</p>${active.exam.questions.map((question, index) => `<div style="margin:18px 0;border-bottom:1px solid #dcefee;padding-bottom:12px"><b>${index + 1}. ${escapeHtml(question.text)}</b>${answerKey ? `<p>الإجابة الصحيحة: ${question.correct.map(answer => escapeHtml(question.options[answer] || '')).join('، ')}</p><p>${escapeHtml(question.explanation)}</p>` : `<ol>${question.options.map(option => `<li>${escapeHtml(option)}</li>`).join('')}</ol>`}</div>`).join('')}</div>`;
    await pdf().set({ margin: 0, filename: `${active.name.replace(/\.pdf$/i, '')}-${answerKey ? 'answer-key' : 'exam'}.pdf`, html2canvas: { scale: 2 }, jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' } }).from(html).save();
  };

  if (subscriptionLoading) return <section className="pt-9"><div className="flex items-center gap-3 rounded-2xl border border-[#dcefee] bg-white p-5 text-sm text-slate-600" role="status"><Loader2 className="animate-spin text-teal" size={19}/>جارٍ التحقق من حالة الاشتراك من الخادم...</div></section>;
  if (!subscriptionActiveNow) return <section className="pt-9"><div className="mx-auto max-w-xl rounded-3xl border border-[#f0d7a0] bg-white p-7 text-center shadow-soft"><span className="mx-auto grid h-16 w-16 place-items-center rounded-2xl bg-[#fff8e8] text-[#9a6d16]"><LockKeyhole size={29}/></span><h1 className="mt-4 font-display text-2xl text-deep">الاختبارات للمشتركين فقط</h1><p className="mt-3 text-sm leading-7 text-slate-600">لا يمكن إنشاء أو استعادة اختبارات PDF قبل تفعيل اشتراك ساري. افتح «حسابي» لتقديم طلب الاشتراك.</p></div></section>;

  return <section className="pt-9">
    <div className="mb-5">
      <span className="text-xs font-bold text-teal">اختباراتك الخاصة</span>
      <h1 className="mt-1 font-display text-2xl">ولّد اختباراً تدريبياً تلقائياً</h1>
      <p className="mt-2 text-sm leading-7 text-slate-500">ارفع ملف محاضرة أو كورس بصيغة PDF، وستنشئ لك المنصة اختباراً تدريبياً مخصصاً من محتوى الملف.</p>
      <p className="mt-1 text-xs leading-6 text-slate-500">يُحلّل النص المستخرج من الملف عبر Gemini فقط. لا يُرسل ملف PDF نفسه.</p>
      <div className="mt-4 grid gap-3 rounded-2xl border border-[#b7deda] bg-[#f3fffd] p-4 text-sm leading-7 text-deep sm:grid-cols-3">
        <div><b className="block text-teal">1. ارفع الملف</b><span>ملف محاضرة أو كورس PDF.</span></div>
        <div><b className="block text-teal">2. ولّد تلقائياً</b><span>حتى 3 طلبات خلال الساعة.</span></div>
        <div><b className="block text-teal">3. تدرب بذكاء</b><span>تُنشأ أسئلة من محتوى الملف وتجيب عنها داخل المنصة.</span></div>
      </div>
    </div>
    <div className="rounded-3xl border border-[#dcefee] bg-white p-5 shadow-soft md:p-7">
      <div className="mb-4 rounded-2xl border border-[#b7deda] bg-[#f3fffd] p-4">
        <button type="button" disabled={loading || quotaLoading || !quota || quota.remaining === 0} onClick={() => fileInput.current?.click()} className="flex w-full items-center justify-center gap-2 rounded-xl bg-teal px-4 py-3 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-50">
          {loading ? <Loader2 className="animate-spin" size={18}/> : <UploadCloud size={18}/>}إنشاء اختبار تلقائي من PDF
        </button>
        <p className="mt-3 text-sm leading-7 text-deep">أنشئ اختباراتك تلقائياً بمجرد رفع ملف PDF، وسيقوم النظام بتحليل المحتوى وإنشاء أسئلة تعليمية لاختبار مدى فهمك.</p>
        <p className="mt-2 text-xs leading-6 text-slate-600">You can create your own practice exams simply by uploading a PDF file. Our system will automatically analyze the document and generate examination questions for you.</p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white px-3 py-2 text-xs" role="status">
          <span className="font-bold text-teal">{quotaLoading ? 'جارٍ تحميل رصيد التوليد...' : quota ? `الطلبات المتبقية خلال الساعة: ${quota.remaining} من ${PDF_GENERATION_LIMIT}` : 'تعذر التحقق من الرصيد؛ حدّث الصفحة لإعادة المحاولة.'}</span>
          {quota?.remaining === 0 && quota.resetAt && <span className="text-[#b45309]">تتوفر محاولة جديدة بعد {new Date(quota.resetAt).toLocaleString('ar')}</span>}
        </div>
        {quota?.remaining === 0 && <p className="mt-2 text-xs font-bold text-[#c85f50]" role="alert">وصلت إلى الحد الأقصى: 3 طلبات خلال الساعة. يمكنك إنشاء اختبار PDF جديد بعد انتهاء النافذة.</p>}
        <input ref={fileInput} type="file" multiple accept="application/pdf,.pdf" className="sr-only" disabled={loading || quotaLoading || !quota || quota.remaining === 0} onChange={event => { void chooseFiles(event.target.files); event.currentTarget.value = ''; }}/>
      </div>
      <div className="mb-4 grid gap-3 sm:grid-cols-[1fr_auto]"><label className="text-xs font-bold">مستوى صعوبة الأسئلة<select value={difficulty} onChange={event => setDifficulty(event.target.value as Difficulty)} className="mt-1 block w-full rounded-xl border border-[#e4eef0] p-3 text-sm"><option value="easy">سهل</option><option value="medium">متوسط</option><option value="hard">صعب</option></select></label><div className="self-end text-xs text-slate-500">حتى 5 ملفات في الاختيار • 25 ميجابايت للملف</div></div>
      <button type="button" onClick={() => fileInput.current?.click()} disabled={loading || quotaLoading || !quota || quota.remaining === 0} className={`flex min-h-36 w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed p-5 text-center transition ${quota && quota.remaining > 0 && !quotaLoading ? 'border-[#b7deda] bg-[#f8ffff] hover:border-teal' : 'cursor-not-allowed border-slate-200 bg-slate-50 opacity-70'}`}>
        {loading ? <Loader2 className="animate-spin text-teal" size={34}/> : <UploadCloud className="text-teal" size={34}/>}<b className="mt-3 text-sm">{loading ? 'جارٍ إنشاء الاختبار من محتوى الملف...' : 'اختر ملف المحاضرة أو الكورس PDF'}</b><small className="mt-1 text-xs text-slate-500">حتى 25 ميجابايت لكل ملف • لا يتم خلط محتوى الملفات</small>
      </button>
    </div>
    {(message || error) && <div className={`mt-4 flex items-start gap-2 rounded-xl p-3 text-xs leading-6 ${error ? 'bg-[#fff0ed] text-[#c85f50]' : 'bg-mint text-deep'}`} role={error ? 'alert' : 'status'}>{error ? <AlertTriangle size={17}/> : <CheckCircle2 size={17}/>}<span>{error || message}</span></div>}
    {generationJob?.status === 'running' && <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal/20 bg-mint p-4 text-sm text-deep" role="status"><div><b className="block">جاري توليد الاختبارات</b><span className="text-xs leading-6">{generationJob.completed} من {generationJob.total} مكتمل{generationJob.currentFile ? ` — ${generationJob.currentFile}` : ''}. العملية تستمر عند التنقل بين صفحات التطبيق ولا تتوقف إلا عند اكتمالها أو إلغائها يدوياً.</span></div><button type="button" onClick={() => ownerUid && cancelPdfExamGeneration(ownerUid)} className="rounded-xl border border-[#c85f50] px-3 py-2 text-xs font-bold text-[#c85f50]">إلغاء العملية</button></div>}
    {documents.length > 0 && <div className="mt-5 grid gap-3 md:grid-cols-3">{documents.map(document => <button type="button" key={document.id} onClick={() => selectDocument(document)} className={`rounded-2xl border p-4 text-right ${document.id === activeId ? 'border-teal bg-mint' : 'border-[#e4eef0] bg-white'}`}><FileText className="text-teal" size={20}/><b className="mt-2 block truncate text-sm">{document.name}</b><small className="text-xs text-slate-500">{document.exam.questions.length} أسئلة • {document.attempts.length} محاولة تدريب محفوظة محلياً</small></button>)}</div>}
    {active && <div className="mt-5 rounded-3xl border border-[#e4eef0] bg-white p-5 shadow-soft"><div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2"><FileText className="text-teal" size={20}/><div><b className="block truncate text-sm">{active.name}</b><small className="text-xs text-slate-500">{active.exam.questions.length} أسئلة • جميع بيانات التدريب محفوظة محلياً</small></div></div><div className="flex flex-wrap gap-2"><button type="button" onClick={() => void download(false)} className="flex items-center gap-1 rounded-xl border border-teal px-3 py-2 text-xs font-bold text-teal"><Download size={14}/>الامتحان PDF</button><button type="button" onClick={() => void download(true)} className="flex items-center gap-1 rounded-xl border border-teal px-3 py-2 text-xs font-bold text-teal"><Download size={14}/>مفتاح الإجابة</button><button type="button" onClick={deleteActiveExam} className="flex items-center gap-1 rounded-xl border border-[#efb0a5] px-3 py-2 text-xs font-bold text-[#c85f50]"><Trash2 size={14}/>حذف نهائي</button></div></div>
      {!result && <><div className="space-y-5">{active.exam.questions.map((question, index) => <Question key={`${active.id}-${index}`} question={question} index={index} value={answers[index] || []} onChange={option => setAnswer(index, option, question.type === 'multiple')}/>)}</div>
      <button type="button" onClick={submitPrivateAttempt} className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-teal py-3.5 text-sm font-bold text-white">تقديم الاختبار وتصحيحه <CheckCircle2 size={17}/></button></>}
    </div>}
    {active && active.attempts.length > 0 && <div className="mt-5 rounded-3xl border border-[#e4eef0] bg-white p-5 shadow-soft"><h2 className="flex items-center gap-2 font-display text-xl"><History size={20} className="text-teal"/>سجل المحاولات المحلية</h2><div className="mt-3 grid gap-2 sm:grid-cols-3">{active.attempts.map((attempt, index) => <div key={attempt.submittedAt} className="rounded-xl bg-[#f8fbfb] p-3 text-sm">المحاولة {index + 1}<strong className="mr-2 text-teal">{attempt.score}%</strong><small className="mt-1 block text-xs text-slate-500">{new Date(attempt.submittedAt).toLocaleString('ar')}</small></div>)}</div></div>}
    {result && active && <div className="mt-5 rounded-3xl border border-[#b7deda] bg-white p-5 shadow-soft"><h2 className="font-display text-xl">نتيجة المحاولة المحلية: <span className="text-teal">{result.score}%</span></h2><p className="mt-2 text-sm text-slate-600">يمكنك إعادة المحاولة متى شئت، ثم مقارنة إجاباتك بالتصحيح التفصيلي أدناه.</p><button type="button" onClick={retryAttempt} className="mt-5 flex items-center gap-2 rounded-xl border border-teal px-4 py-2 text-xs font-bold text-teal"><RefreshCw size={15}/>إعادة محاولة</button><div className="mt-6 space-y-4 border-t border-[#e4eef0] pt-5"><h3 className="font-display text-lg">تصحيح الإجابات</h3>{active.exam.questions.map((question, index) => { const submitted = result.answers[index] || []; const correct = isCorrect(question, submitted); return <div key={`review-${active.id}-${index}`} className="rounded-2xl border border-[#e4eef0] p-4"><p className="font-bold leading-7">{index + 1}. {question.text}</p><div className="mt-3 grid gap-2">{question.options.map((option, optionIndex) => { const isAnswerCorrect = question.correct.includes(optionIndex); const isAnswerWrong = submitted.includes(optionIndex) && !isAnswerCorrect; return <div key={optionIndex} className={`rounded-xl border p-3 text-sm ${isAnswerCorrect ? 'border-teal bg-mint text-deep' : isAnswerWrong ? 'border-[#ef9b8d] bg-[#fff0ed] text-[#b94b3d]' : 'border-[#e4eef0] text-slate-600'}`}><span className="font-bold">{isAnswerCorrect ? 'الإجابة الصحيحة: ' : isAnswerWrong ? 'إجابتك الخاطئة: ' : ''}</span>{option}</div>; })}</div><p className={`mt-3 text-xs font-bold ${correct ? 'text-teal' : 'text-[#c85f50]'}`}>{correct ? 'إجابة صحيحة' : 'إجابة غير صحيحة'}</p></div>; })}</div></div>}
    {scoreNotice && (() => { const feedback = scoreFeedback(scoreNotice.score); return <div className="fixed inset-0 z-[70] grid place-items-center bg-[#0c344b33] p-4 backdrop-blur-[2px]" role="status" aria-live="polite"><div className="w-full max-w-sm rounded-3xl border border-[#b7deda] bg-white p-6 text-center shadow-2xl"><button type="button" key={`${feedback.motion}-${petInteraction}`} onClick={() => setPetInteraction(value => value + 1)} className={`score-pet ${feedback.motion} mx-auto block cursor-pointer rounded-full border-0 bg-transparent text-7xl leading-none`} aria-label="اضغط على الحيوان للتفاعل معه">{feedback.animal}</button><p className="mt-3 text-sm font-bold text-slate-500">تم تقديم الاختبار وتصحيحه</p><p className="mt-1 font-display text-4xl text-teal">{scoreNotice.score}%</p><p className="mt-3 font-display text-xl text-deep">{feedback.title}</p><p className="mt-2 text-sm leading-7 text-slate-600">{feedback.detail}</p><p className="mt-1 text-xs text-slate-500">اضغط على الحيوان ليحتفل معك أو يشجعك!</p><button type="button" onClick={() => setScoreNotice(null)} className="mt-5 rounded-xl bg-teal px-6 py-3 text-sm font-bold text-white">عرض التصحيح</button></div></div>; })()}
  </section>;
}

function Question({ question, index, value, onChange }: { question: GeneratedExamQuestion; index: number; value: number[]; onChange: (value: number) => void }) {
  const multiple = question.type === 'multiple';
  return <fieldset className="rounded-2xl border border-[#e4eef0] p-4"><legend className="px-2 text-sm font-bold">{index + 1}. {question.text} <small className="mr-1 text-teal">({typeLabel(question.type)})</small></legend><div className="mt-3 grid gap-2">{question.options.map((option, optionIndex) => <label key={optionIndex} className={`flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm ${value.includes(optionIndex) ? 'border-teal bg-mint' : 'border-[#e4eef0]'}`}><input type={multiple ? 'checkbox' : 'radio'} name={`private-question-${index}`} checked={value.includes(optionIndex)} onChange={() => onChange(optionIndex)} className="accent-[#078c97]"/><span>{option}</span></label>)}</div></fieldset>;
}
function typeLabel(type: QuestionType) { return type === 'multiple' ? 'اختر كل الصحيح' : type === 'true-false' ? 'صح أو خطأ' : 'اختيار واحد'; }
function difficultyLabel(value: string) { return value === 'easy' ? 'سهل' : value === 'hard' ? 'صعب' : 'متوسط'; }
function escapeHtml(value: string) { return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[character] || character)); }
