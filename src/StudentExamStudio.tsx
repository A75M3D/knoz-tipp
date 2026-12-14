import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Download, FileText, History, Loader2, LockKeyhole, RefreshCw, Trophy, UploadCloud } from 'lucide-react';
import { generateExamFromText, type GeneratedExam, type GeneratedExamQuestion, type QuestionType } from './lib/aiExam';
import { extractPdfText } from './lib/pdfText';
import { getPublishedExamsForStudent, getStudentExamResults, startPublishedExam, submitPublishedExam, type ExamRecord, type StartedPublishedExam, type StudentExamResult } from './lib/firestore';

const MAX_FILE_SIZE = 25 * 1024 * 1024;
const MAX_FILES = 5;
type Difficulty = 'easy' | 'medium' | 'hard';
type Attempt = { score: number; answers: number[][]; submittedAt: string };
type ExamDocument = { id: string; name: string; size: number; exam: GeneratedExam; attempts: Attempt[]; createdAt: string };

type Props = { subscribed: boolean; subscriptionLoading?: boolean };

async function documentId(file: File) {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return `knooz-private-exam:${Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, '0')).join('')}`;
}
function readDocument(id: string): ExamDocument | null { try { return JSON.parse(localStorage.getItem(id) || 'null') as ExamDocument | null; } catch { return null; } }
function isCorrect(question: GeneratedExamQuestion, answer: number[]) { return question.correct.length === answer.length && question.correct.every(index => answer.includes(index)); }

export default function StudentExamStudio({ subscribed, subscriptionLoading = false }: Props) {
  const [documents, setDocuments] = useState<ExamDocument[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [answers, setAnswers] = useState<number[][]>([]);
  const [difficulty, setDifficulty] = useState<Difficulty>('medium');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<Attempt | null>(null);
  const [publishedExams, setPublishedExams] = useState<ExamRecord[]>([]);
  const [publishedExamsError, setPublishedExamsError] = useState('');
  const [publishedExamsLoading, setPublishedExamsLoading] = useState(false);
  const [startingExamId, setStartingExamId] = useState<string | null>(null);
  const [startedExam, setStartedExam] = useState<StartedPublishedExam | null>(null);
  const [startedAnswers, setStartedAnswers] = useState<number[][]>([]);
  const [startedResult, setStartedResult] = useState<{ score?: number; percentage?: number; totalQuestions?: number; correctAnswersCount?: number } | null>(null);
  const [studentResults, setStudentResults] = useState<StudentExamResult[]>([]);
  const active = documents.find(document => document.id === activeId) || null;
  const attemptsLeft = active ? Math.max(0, 3 - active.attempts.length) : 0;

  useEffect(() => {
    if (subscriptionLoading || !subscribed) { setPublishedExams([]); setPublishedExamsError(''); return; }
    let cancelled = false;
    const loadPublished = async () => {
      if (!cancelled) setPublishedExamsLoading(true);
      try {
        const [exams, results] = await Promise.all([getPublishedExamsForStudent(), getStudentExamResults()]);
        if (!cancelled) { setPublishedExams(exams); setStudentResults(results); setPublishedExamsError(''); }
      } catch (error) {
        if (!cancelled) {
          console.error('[KNOOZ_PUBLISHED_EXAMS_LOAD]', error);
          setPublishedExamsError(error instanceof Error ? error.message : 'تعذر تحميل الاختبارات المنشورة حالياً.');
        }
      } finally { if (!cancelled) setPublishedExamsLoading(false); }
    };
    void loadPublished();
    const timer = window.setInterval(() => { void loadPublished(); }, 5000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [subscribed, subscriptionLoading]);

  const chooseFiles = async (files: FileList | null) => {
    if (!files?.length) return;
    setError(''); setMessage(''); setResult(null);
    if (subscriptionLoading) return setError('جارٍ التحقق من الاشتراك، حاول بعد لحظات.');
    if (!subscribed) return setError('الاختبارات الخاصة متاحة للمشتركين فقط.');
    const selected = Array.from(files).slice(0, MAX_FILES);
    if (files.length > MAX_FILES) setMessage('تم اختيار أول خمسة ملفات فقط.');
    if (selected.some(file => (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) || file.size > MAX_FILE_SIZE)) {
      return setError('اختر ملف محاضرة أو كورس بصيغة PDF، وبحجم لا يتجاوز 25 ميجابايت لكل ملف.');
    }
    setLoading(true);
    try {
      const generated: ExamDocument[] = [];
      for (const file of selected) {
        const id = await documentId(file);
        const stored = readDocument(id);
        if (stored && stored.exam.difficulty === difficulty) { generated.push(stored); continue; }
        const extracted = await extractPdfText(file);
        const exam = await generateExamFromText(extracted.text, 10, difficulty, 'student');
        const record: ExamDocument = { id, name: file.name, size: file.size, exam, attempts: stored?.attempts || [], createdAt: stored?.createdAt || new Date().toISOString() };
        localStorage.setItem(id, JSON.stringify(record));
        generated.push(record);
      }
      setDocuments(generated); setActiveId(generated[0]?.id || null); setAnswers([]);
      setMessage(`تم إنشاء ${generated.length} اختبار مستقل؛ كل اختبار مرتبط بمحتوى ملفه فقط.`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'تعذر تحليل الملفات وإنشاء الاختبارات.'); }
    finally { setLoading(false); }
  };

  const selectDocument = (document: ExamDocument) => { setActiveId(document.id); setAnswers([]); setResult(null); setError(''); };
  const beginPublishedExam = async (examId: string) => {
    setStartingExamId(examId); setPublishedExamsError(''); setStartedResult(null);
    try { const started = await startPublishedExam(examId); setStartedExam(started); setStartedAnswers([]); window.scrollTo({ top: 0, behavior: 'smooth' }); }
    catch (cause) { setPublishedExamsError(cause instanceof Error ? cause.message : 'تعذر بدء الاختبار.'); }
    finally { setStartingExamId(null); }
  };
  const setStartedAnswer = (questionIndex: number, optionIndex: number, multiple: boolean) => setStartedAnswers(current => {
    const next = current.map(answer => [...answer]); const existing = next[questionIndex] || [];
    next[questionIndex] = multiple ? (existing.includes(optionIndex) ? existing.filter(index => index !== optionIndex) : [...existing, optionIndex].sort()) : [optionIndex];
    return next;
  });
  const finishPublishedExam = async () => {
    if (!startedExam || startedAnswers.length !== startedExam.items.length || startedAnswers.some(answer => !answer?.length)) return setPublishedExamsError('أجب عن كل أسئلة الاختبار قبل التسليم.');
    setPublishedExamsLoading(true); setPublishedExamsError('');
    try { const response = await submitPublishedExam(startedExam.attemptId, startedAnswers); setStartedResult(response.result || null); const saved = await getStudentExamResults(); setStudentResults(saved); }
    catch (cause) { setPublishedExamsError(cause instanceof Error ? cause.message : 'تعذر تسليم الاختبار.'); }
    finally { setPublishedExamsLoading(false); }
  };
  const setAnswer = (questionIndex: number, optionIndex: number, multiple: boolean) => setAnswers(current => {
    const next = current.map(answer => [...answer]);
    const existing = next[questionIndex] || [];
    next[questionIndex] = multiple ? (existing.includes(optionIndex) ? existing.filter(index => index !== optionIndex) : [...existing, optionIndex].sort()) : [optionIndex];
    return next;
  });
  const submit = () => {
    if (!active || attemptsLeft === 0 || answers.length !== active.exam.questions.length || answers.some(answer => !answer?.length)) return setError('أجب عن كل الأسئلة قبل إرسال المحاولة.');
    const correct = active.exam.questions.reduce((total, question, index) => total + (isCorrect(question, answers[index]) ? 1 : 0), 0);
    const attempt: Attempt = { score: Math.round((correct / active.exam.questions.length) * 100), answers: answers.map(answer => [...answer]), submittedAt: new Date().toISOString() };
    const updated = { ...active, attempts: [...active.attempts, attempt] };
    localStorage.setItem(active.id, JSON.stringify(updated));
    setDocuments(current => current.map(document => document.id === active.id ? updated : document)); setResult(attempt); setAnswers([]); setMessage(`تم تصحيح المحاولة. نتيجتك ${attempt.score}%.`);
  };
  const download = async (answerKey = false) => {
    if (!active) return;
    const mod = await import('html2pdf.js'); const pdf = (mod as any).default || mod;
    const title = answerKey ? 'مفتاح الإجابة' : 'الامتحان';
    const html = `<div dir="rtl" style="font-family:Arial;padding:28px;color:#173f4a"><h1>كنوز طب — ${title}</h1><p>${active.name} • مستوى الصعوبة: ${difficultyLabel(active.exam.difficulty || difficulty)}</p>${active.exam.questions.map((question, index) => `<div style="margin:18px 0;border-bottom:1px solid #dcefee;padding-bottom:12px"><b>${index + 1}. ${escapeHtml(question.text)}</b>${answerKey ? `<p>الإجابة الصحيحة: ${question.correct.map(answer => escapeHtml(question.options[answer])).join('، ')}</p><p>${escapeHtml(question.explanation)}</p>` : `<ol>${question.options.map(option => `<li>${escapeHtml(option)}</li>`).join('')}</ol>`}</div>`).join('')}</div>`;
    await pdf().set({ margin: 0, filename: `${active.name.replace(/\.pdf$/i, '')}-${answerKey ? 'answer-key' : 'exam'}.pdf`, html2canvas: { scale: 2 }, jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' } }).from(html).save();
  };

  return <section className="pt-9"><div className="mb-5"><span className="text-xs font-bold text-teal">اختباراتي</span><h1 className="mt-1 font-display text-2xl">حوّل محاضرتك إلى اختبار تدريبي</h1><p className="mt-2 text-sm leading-7 text-slate-500">ارفع ملف محاضرة أو كورس بصيغة PDF، وستنشئ لك المنصة اختبارًا تدريبيًا مخصصًا من محتوى الملف.</p><div className="mt-4 grid gap-3 rounded-2xl border border-[#b7deda] bg-[#f3fffd] p-4 text-sm leading-7 text-deep sm:grid-cols-3"><div><b className="block text-teal">1. اختر الملف</b><span>ملف محاضرة أو كورس PDF.</span></div><div><b className="block text-teal">2. ارفع وابدأ</b><span>حتى 5 ملفات، كل ملف أقل من 25 ميجابايت.</span></div><div><b className="block text-teal">3. تدرب بذكاء</b><span>تُنشأ أسئلة من محتوى الملف وتجيب عنها داخل المنصة.</span></div></div></div>
    {subscriptionLoading ? <div className="mb-5 flex items-center gap-3 rounded-2xl border border-[#dcefee] bg-white p-4 text-sm text-slate-600" role="status"><Loader2 className="animate-spin text-teal" size={19}/>جارٍ التحقق من الاشتراك...</div> : !subscribed && <div className="mb-5 flex items-center gap-3 rounded-2xl border border-[#f0d7a0] bg-[#fffaf0] p-4 text-sm text-[#8f691d]"><LockKeyhole size={19}/><span>الاختبارات الخاصة متاحة للمشتركين فقط.</span></div>}
    {subscribed && <div className="mb-5 rounded-3xl border border-[#dcefee] bg-white p-5 shadow-soft"><div className="mb-4 flex items-center justify-between gap-3"><div><span className="text-xs font-bold text-teal">اختبارات الإدارة</span><h2 className="mt-1 font-display text-xl">الاختبارات المنشورة</h2></div><span className="rounded-full bg-mint px-3 py-1 text-[11px] font-bold text-teal">تحديث فوري</span></div>{publishedExamsError && <p className="mb-3 rounded-xl bg-[#fff0ed] p-4 text-sm text-[#c85f50]" role="alert">{publishedExamsError}</p>}{publishedExamsLoading && publishedExams.length === 0 ? <p className="rounded-xl bg-[#f8fbfb] p-4 text-sm text-slate-500" role="status">جارٍ تحميل الاختبارات المنشورة...</p> : publishedExams.length === 0 ? <p className="rounded-xl bg-[#f8fbfb] p-4 text-sm text-slate-500">لا توجد اختبارات منشورة حالياً.</p> : <div className="grid gap-3 md:grid-cols-2">{publishedExams.map(exam => { const latest = studentResults.find(result => result.examId === exam.id); const attempts = studentResults.filter(result => result.examId === exam.id).length; return <div key={exam.id} className="rounded-2xl border border-[#e4eef0] bg-[#f8ffff] p-4"><div className="flex items-start gap-3"><FileText className="mt-0.5 shrink-0 text-teal" size={20}/><div className="min-w-0"><b className="block truncate text-sm">{exam.title}</b><small className="mt-1 block text-xs text-slate-500">{exam.questions} أسئلة • {exam.durationMinutes} دقيقة</small>{latest && <small className="mt-2 block rounded-lg bg-mint px-2 py-1 text-xs font-bold text-teal">آخر نتيجة: {latest.score}% • {attempts} محاولة</small>}</div></div><button type="button" disabled={startingExamId === exam.id} onClick={() => void beginPublishedExam(exam.id)} className="mt-3 flex w-full items-center justify-center gap-2 rounded-xl bg-teal py-2.5 text-xs font-bold text-white disabled:opacity-60">{startingExamId === exam.id ? <><Loader2 size={15} className="animate-spin"/>جارٍ بدء الاختبار...</> : 'بدء الاختبار'}</button></div>})}</div>}{studentResults.length > 0 && <div className="mt-4 rounded-2xl border border-[#e4eef0] bg-[#fbffff] p-4"><h3 className="flex items-center gap-2 font-display text-base"><History size={18} className="text-teal"/>درجاتي المحفوظة</h3><div className="mt-3 grid gap-2 sm:grid-cols-2">{studentResults.map(result => <div key={result.id} className="flex items-center justify-between gap-3 rounded-xl bg-white p-3 text-xs"><span>اختبار {result.examId.slice(0, 8)} • {result.totalQuestions} أسئلة</span><b className="text-teal">{result.score}%</b><small className="text-slate-500">{result.submittedAt ? new Date(result.submittedAt).toLocaleDateString('ar') : ''}</small></div>)}</div></div>}{startedExam && <div className="mt-5 rounded-2xl border-2 border-teal bg-white p-4"><div className="mb-4 flex flex-wrap items-center justify-between gap-3"><div><span className="text-xs font-bold text-teal">اختبار مباشر</span><h3 className="font-display text-lg">{startedExam.title}</h3></div><small className="text-xs text-slate-500">ينتهي: {new Date(startedExam.expiresAt).toLocaleTimeString('ar')}</small></div>{startedResult ? <div className="rounded-2xl bg-mint p-5 text-center"><Trophy className="mx-auto text-teal" size={30}/><b className="mt-2 block text-lg">نتيجتك: {startedResult.score ?? startedResult.percentage ?? 0}%</b><small className="mt-1 block text-sm text-slate-500">أجبت عن {startedResult.correctAnswersCount ?? 0} من {startedResult.totalQuestions ?? startedExam.items.length} إجابات صحيحة.</small></div> : <><div className="space-y-4">{startedExam.items.map((question, index) => <fieldset key={`${startedExam.attemptId}-${index}`} className="rounded-2xl border border-[#e4eef0] p-4"><legend className="px-2 text-sm font-bold">{index + 1}. {question.text}</legend><div className="mt-3 grid gap-2">{question.options.map((option, optionIndex) => <label key={optionIndex} className={`flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm ${startedAnswers[index]?.includes(optionIndex) ? 'border-teal bg-mint' : 'border-[#e4eef0]'}`}><input type={question.type === 'multiple' ? 'checkbox' : 'radio'} name={`published-question-${index}`} checked={startedAnswers[index]?.includes(optionIndex) || false} onChange={() => setStartedAnswer(index, optionIndex, question.type === 'multiple')} className="accent-[#078c97]"/><span>{option}</span></label>)}</div></fieldset>)}</div><button type="button" onClick={() => void finishPublishedExam()} disabled={publishedExamsLoading} className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-teal py-3.5 text-sm font-bold text-white disabled:opacity-60">{publishedExamsLoading ? <><Loader2 size={17} className="animate-spin"/>جارٍ التصحيح...</> : 'تسليم الاختبار'}</button></>}</div>}</div>}
    <div className="rounded-3xl border border-[#dcefee] bg-white p-5 shadow-soft md:p-7"><div className="mb-4 grid gap-3 sm:grid-cols-[1fr_auto]"><label className="text-xs font-bold">مستوى صعوبة الأسئلة<select value={difficulty} onChange={event => setDifficulty(event.target.value as Difficulty)} className="mt-1 block w-full rounded-xl border border-[#e4eef0] p-3 text-sm"><option value="easy">سهل</option><option value="medium">متوسط</option><option value="hard">صعب</option></select></label><div className="self-end text-xs text-slate-500">حتى 5 ملفات PDF • 25 ميجابايت للملف</div></div><label className={`flex min-h-44 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-5 text-center transition ${subscribed && !subscriptionLoading ? 'border-[#b7deda] bg-[#f8ffff] hover:border-teal' : 'cursor-not-allowed border-slate-200 bg-slate-50 opacity-70'}`}><input type="file" multiple accept="application/pdf,.pdf" className="hidden" disabled={!subscribed || subscriptionLoading || loading} onChange={event => { void chooseFiles(event.target.files); event.currentTarget.value = ''; }}/>{loading ? <Loader2 className="animate-spin text-teal" size={34}/> : <UploadCloud className="text-teal" size={34}/>}<b className="mt-3 text-sm">{loading ? 'جارٍ إنشاء الاختبار من محتوى الملف...' : 'ارفع ملف المحاضرة أو الكورس PDF'}</b><small className="mt-1 text-xs text-slate-500">حتى 25 ميجابايت لكل ملف • لا يتم خلط محتوى الملفات</small></label></div>
    {(message || error) && <div className={`mt-4 flex items-start gap-2 rounded-xl p-3 text-xs leading-6 ${error ? 'bg-[#fff0ed] text-[#c85f50]' : 'bg-mint text-deep'}`} role={error ? 'alert' : 'status'}>{error ? <AlertTriangle size={17}/> : <CheckCircle2 size={17}/>}<span>{error || message}</span></div>}
    {documents.length > 0 && <div className="mt-5 grid gap-3 md:grid-cols-3">{documents.map(document => <button key={document.id} onClick={() => selectDocument(document)} className={`rounded-2xl border p-4 text-right ${document.id === activeId ? 'border-teal bg-mint' : 'border-[#e4eef0] bg-white'}`}><FileText className="text-teal" size={20}/><b className="mt-2 block truncate text-sm">{document.name}</b><small className="text-xs text-slate-500">{document.exam.questions.length} أسئلة • {document.attempts.length}/3 محاولات</small></button>)}</div>}
    {active && <div className="mt-5 rounded-3xl border border-[#e4eef0] bg-white p-5 shadow-soft"><div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2"><FileText className="text-teal" size={20}/><div><b className="block truncate text-sm">{active.name}</b><small className="text-xs text-slate-500">{active.exam.questions.length} أسئلة • المحاولات المتبقية: {attemptsLeft}</small></div></div><div className="flex flex-wrap gap-2"><button onClick={() => void download(false)} className="flex items-center gap-1 rounded-xl border border-teal px-3 py-2 text-xs font-bold text-teal"><Download size={14}/>الامتحان PDF</button><button onClick={() => void download(true)} className="flex items-center gap-1 rounded-xl border border-teal px-3 py-2 text-xs font-bold text-teal"><Download size={14}/>مفتاح الإجابة</button></div></div>{attemptsLeft === 0 ? <div className="rounded-xl bg-[#f8fbfb] p-4 text-center text-sm text-slate-500">اكتملت المحاولات الثلاث لهذا الملف.</div> : <><div className="space-y-5">{active.exam.questions.map((question, index) => <Question key={`${active.id}-${index}`} question={question} index={index} value={answers[index] || []} onChange={option => setAnswer(index, option, question.type === 'multiple')}/>)}</div><button onClick={submit} className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-teal py-3.5 text-sm font-bold text-white">تصحيح المحاولة <CheckCircle2 size={17}/></button></>}</div>}
    {active && active.attempts.length > 0 && <div className="mt-5 rounded-3xl border border-[#e4eef0] bg-white p-5 shadow-soft"><h2 className="flex items-center gap-2 font-display text-xl"><History size={20} className="text-teal"/>سجل المحاولات</h2><div className="mt-3 grid gap-2 sm:grid-cols-3">{active.attempts.map((attempt, index) => <div key={attempt.submittedAt} className="rounded-xl bg-[#f8fbfb] p-3 text-sm">المحاولة {index + 1}<strong className="mr-2 text-teal">{attempt.score}%</strong><small className="mt-1 block text-xs text-slate-500">{new Date(attempt.submittedAt).toLocaleString('ar')}</small></div>)}</div></div>}
    {result && <div className="mt-5 rounded-3xl border border-[#b7deda] bg-white p-5 shadow-soft"><h2 className="font-display text-xl">نتيجة المحاولة: <span className="text-teal">{result.score}%</span></h2><button onClick={() => { setResult(null); setAnswers([]); }} className="mt-5 flex items-center gap-2 rounded-xl border border-teal px-4 py-2 text-xs font-bold text-teal"><RefreshCw size={15}/>محاولة جديدة</button></div>}
  </section>;
}

function Question({ question, index, value, onChange }: { question: GeneratedExamQuestion; index: number; value: number[]; onChange: (value: number) => void }) { const multiple = question.type === 'multiple'; return <fieldset className="rounded-2xl border border-[#e4eef0] p-4"><legend className="px-2 text-sm font-bold">{index + 1}. {question.text} <small className="mr-1 text-teal">({typeLabel(question.type)})</small></legend><div className="mt-3 grid gap-2">{question.options.map((option, optionIndex) => <label key={optionIndex} className={`flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm ${value.includes(optionIndex) ? 'border-teal bg-mint' : 'border-[#e4eef0]'}`}><input type={multiple ? 'checkbox' : 'radio'} name={`private-question-${index}`} checked={value.includes(optionIndex)} onChange={() => onChange(optionIndex)} className="accent-[#078c97]"/><span>{option}</span></label>)}</div></fieldset>; }
function typeLabel(type: QuestionType) { return type === 'multiple' ? 'اختر كل الصحيح' : type === 'true-false' ? 'صح أو خطأ' : 'اختيار واحد'; }
function difficultyLabel(value: string) { return value === 'easy' ? 'سهل' : value === 'hard' ? 'صعب' : 'متوسط'; }
function escapeHtml(value: string) { return value.replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' }[character] || character)); }
