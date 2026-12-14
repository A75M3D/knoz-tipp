import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileText, Loader2, LockKeyhole, RefreshCw, Trophy, UploadCloud } from 'lucide-react';
import { generateExamFromText, type GeneratedExam, type GeneratedExamQuestion } from './lib/aiExam';
import { extractPdfText } from './lib/pdfText';

const MAX_FILE_SIZE = 15 * 1024 * 1024;

type Attempt = { score: number; answers: number[]; submittedAt: string };

type Props = { subscribed: boolean };

export default function StudentExamStudio({ subscribed }: Props) {
  const [file, setFile] = useState<File | null>(null);
  const [exam, setExam] = useState<GeneratedExam | null>(null);
  const [answers, setAnswers] = useState<number[]>([]);
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState<Attempt | null>(null);
  const fileKey = useMemo(() => file ? `knooz-private-exam:${file.name}:${file.size}:${file.lastModified}` : '', [file]);
  const attemptsLeft = Math.max(0, 3 - attempts.length);

  const chooseFile = async (nextFile: File | undefined) => {
    if (!nextFile) return;
    setError(''); setMessage(''); setResult(null); setExam(null); setAnswers([]); setFile(nextFile);
    if (!subscribed) { setError('رفع ملفات الاختبارات الخاصة متاح للطلاب المسجلين ذوي الاشتراك الفعال فقط.'); return; }
    if (nextFile.type !== 'application/pdf' && !nextFile.name.toLowerCase().endsWith('.pdf')) { setError('اختر ملف PDF فقط.'); return; }
    if (nextFile.size > MAX_FILE_SIZE) { setError('حجم ملف PDF يجب ألا يتجاوز 15 ميجابايت.'); return; }
    setLoading(true);
    try {
      const stored = JSON.parse(localStorage.getItem(fileKey) || '{"attempts":[]}') as { attempts?: Attempt[]; exam?: GeneratedExam };
      const savedAttempts = Array.isArray(stored.attempts) ? stored.attempts : [];
      setAttempts(savedAttempts);
      if (stored.exam && savedAttempts.length < 3) { setExam(stored.exam); setMessage('تم استعادة اختبارك الخاص من هذا الجهاز.'); return; }
      const extracted = await extractPdfText(nextFile);
      const generated = await generateExamFromText(extracted.text, 10, 'student');
      setExam(generated);
      localStorage.setItem(fileKey, JSON.stringify({ attempts: savedAttempts, exam: generated }));
      setMessage(`تم تحليل ${extracted.pages} صفحات وإنشاء اختبار خاص من محتوى الملف.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'تعذر تحليل الملف وإنشاء الاختبار.');
    } finally { setLoading(false); }
  };

  const submit = () => {
    if (!exam || attempts.length >= 3 || answers.length !== exam.questions.length || answers.some(answer => answer < 0)) return setError('أجب عن كل الأسئلة قبل إرسال المحاولة.');
    const score = Math.round((exam.questions.reduce((total, question, index) => total + (question.correct === answers[index] ? 1 : 0), 0) / exam.questions.length) * 100);
    const attempt = { score, answers, submittedAt: new Date().toISOString() };
    const next = [...attempts, attempt];
    setAttempts(next); setResult(attempt); setAnswers([]); setMessage(`تم تصحيح المحاولة. نتيجتك ${score}%.`);
    if (fileKey) localStorage.setItem(fileKey, JSON.stringify({ attempts: next, exam }));
  };

  return <section className="pt-9"><div className="mb-5"><span className="text-xs font-bold text-teal">اختباراتك الخاصة</span><h1 className="mt-1 font-display text-2xl">ارفع ملفًا وتدرّب بذكاء</h1><p className="mt-2 text-sm leading-7 text-slate-500">يُحلّل الملف بعد تسجيل الدخول والاشتراك الفعال، ثم ينشئ اختبارًا خاصًا من محتواه فقط.</p></div>
    {!subscribed && <div className="mb-5 flex items-start gap-3 rounded-2xl border border-[#f0d7a0] bg-[#fffaf0] p-4 text-sm text-[#8f691d]"><LockKeyhole className="mt-0.5 shrink-0" size={19}/><div><b className="block">الاشتراك مطلوب</b><span>سجّل الدخول واشترك أولًا حتى يظهر لك رفع ملفات الاختبارات الخاصة.</span></div></div>}
    <div className="rounded-3xl border border-[#dcefee] bg-white p-5 shadow-soft md:p-7"><label className={`flex min-h-44 cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-5 text-center transition ${subscribed ? 'border-[#b7deda] bg-[#f8ffff] hover:border-teal' : 'cursor-not-allowed border-slate-200 bg-slate-50 opacity-70'}`}><input type="file" accept="application/pdf,.pdf" className="hidden" disabled={!subscribed || loading} onChange={event => { void chooseFile(event.target.files?.[0]); event.currentTarget.value = ''; }}/>{loading ? <Loader2 className="animate-spin text-teal" size={34}/> : <UploadCloud className="text-teal" size={34}/>}<b className="mt-3 text-sm">{loading ? 'جارٍ استخراج النص وإنشاء الاختبار...' : 'اضغط لاختيار ملف PDF'}</b><small className="mt-1 text-xs text-slate-500">الحد الأقصى 15 ميجابايت • الملفات الممسوحة ضوئيًا تحتاج OCR لاحقًا</small></label></div>
    {(message || error) && <div className={`mt-4 flex items-start gap-2 rounded-xl p-3 text-xs leading-6 ${error ? 'bg-[#fff0ed] text-[#c85f50]' : 'bg-mint text-deep'}`} role="status">{error ? <AlertTriangle size={17}/> : <CheckCircle2 size={17}/>}<span>{error || message}</span></div>}
    {file && exam && <div className="mt-5 rounded-3xl border border-[#e4eef0] bg-white p-5 shadow-soft"><div className="mb-5 flex flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-2"><FileText className="text-teal" size={20}/><div><b className="block truncate text-sm">{file.name}</b><small className="text-xs text-slate-500">{exam.questions.length} أسئلة • المحاولات المتبقية: {attemptsLeft}</small></div></div><span className="flex items-center gap-1 rounded-full bg-mint px-3 py-1 text-xs font-bold text-teal"><Trophy size={14}/>اختبار خاص</span></div>{attemptsLeft === 0 ? <div className="rounded-xl bg-[#f8fbfb] p-4 text-center text-sm text-slate-500">اكتملت المحاولات الثلاث لهذا الملف.</div> : <><div className="space-y-5">{exam.questions.map((question, index) => <Question key={`${question.text}-${index}`} question={question} index={index} value={answers[index] ?? -1} onChange={value => setAnswers(current => { const next = [...current]; next[index] = value; return next; })}/>)}</div><button onClick={submit} className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-teal py-3.5 text-sm font-bold text-white">تصحيح المحاولة <CheckCircle2 size={17}/></button></>}</div>}
    {result && exam && <div className="mt-5 rounded-3xl border border-[#b7deda] bg-white p-5 shadow-soft"><h2 className="font-display text-xl">نتيجة المحاولة: <span className="text-teal">{result.score}%</span></h2><div className="mt-4 space-y-3">{exam.questions.map((question, index) => <div key={`result-${index}`} className={`rounded-xl p-3 text-xs leading-6 ${question.correct === result.answers[index] ? 'bg-mint' : 'bg-[#fff0ed]'}`}><b>{index + 1}. {question.text}</b><p className="mt-1">الإجابة الصحيحة: {question.options[question.correct]}</p><p className="text-slate-600">{question.explanation}</p></div>)}</div><button onClick={() => { setResult(null); setAnswers([]); }} className="mt-5 flex items-center gap-2 rounded-xl border border-teal px-4 py-2 text-xs font-bold text-teal"><RefreshCw size={15}/>محاولة جديدة</button></div>}
  </section>;
}

function Question({ question, index, value, onChange }: { question: GeneratedExamQuestion; index: number; value: number; onChange: (value: number) => void }) { return <fieldset className="rounded-2xl border border-[#e4eef0] p-4"><legend className="px-2 text-sm font-bold">{index + 1}. {question.text}</legend><div className="mt-3 grid gap-2">{question.options.map((option, optionIndex) => <label key={optionIndex} className={`flex cursor-pointer items-center gap-2 rounded-xl border p-3 text-sm ${value === optionIndex ? 'border-teal bg-mint' : 'border-[#e4eef0]'}`}><input type="radio" name={`private-question-${index}`} checked={value === optionIndex} onChange={() => onChange(optionIndex)} className="accent-[#078c97]"/><span>{option}</span></label>)}</div></fieldset>; }
