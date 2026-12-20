import { useSyncExternalStore } from 'react';
import { CheckCircle2, Loader2, Trophy, X } from 'lucide-react';
import { clearExamGenerationNotice, getExamGenerationSnapshot, subscribeToExamGeneration, type ExamGenerationStage } from './lib/examGeneration';

const STAGE_LABEL: Record<ExamGenerationStage, string> = {
  identifying: 'قراءة الملف',
  extracting: 'استخراج المحتوى',
  generating: 'إنشاء الأسئلة',
  saving: 'حفظ الاختبار',
  restoring: 'استعادة اختبار محفوظ',
  completed: 'اكتمل الإنشاء',
  error: 'تعذّر إكمال الإنشاء',
};

export default function ExamGenerationStatus({ currentView, onOpenTests }: { currentView: string; onOpenTests: () => void }) {
  const state = useSyncExternalStore(subscribeToExamGeneration, getExamGenerationSnapshot, getExamGenerationSnapshot);
  if (state.status === 'idle' || (currentView === 'quizzes' && state.status !== 'running')) return null;

  const running = state.status === 'running';
  const failed = state.status === 'error';
  return <aside className="exam-global-dock" role={failed ? 'alert' : 'status'} aria-live="polite" aria-atomic="true">
    <div className="flex items-start gap-3">
      <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${failed ? 'bg-[#fff0ed] text-[#c85f50]' : running ? 'bg-mint text-teal' : 'bg-[#fff4d6] text-[#9a6d16]'}`}>
        {running ? <Loader2 className="animate-spin" size={20}/> : failed ? <X size={20}/> : <CheckCircle2 size={20}/ >}
      </span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center justify-between gap-2">
          <b className="text-sm text-deep">{running ? `إنشاء الاختبارات · ${STAGE_LABEL[state.stage || 'identifying']}` : failed ? 'تعذّر إكمال إنشاء الاختبار' : 'اكتمل إنشاء الاختبار'}</b>
          {!running && <button type="button" onClick={clearExamGenerationNotice} aria-label="إغلاق إشعار إنشاء الاختبار" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-slate-400 hover:bg-slate-100"><X size={16}/></button>}
        </div>
        <p className="mt-1 text-xs leading-5 text-slate-500">{state.message}</p>
        {running && <>
          <div className="mt-3 flex items-center justify-between gap-2 text-[10px] font-bold text-teal"><span className="truncate">{state.currentFile}</span><span>{state.completedFiles}/{state.totalFiles} ملف · {state.progress}%</span></div>
          <div className="exam-progress-track mt-1.5" role="progressbar" aria-label="تقدم إنشاء الاختبارات" aria-valuemin={0} aria-valuemax={100} aria-valuenow={state.progress} aria-valuetext={`${state.progress}%؛ ${state.completedMilestones} من ${state.totalMilestones} مراحل مكتملة`}><div className="exam-progress-fill" style={{ width: `${state.progress}%` }}>{state.stage === 'generating' && <span className="exam-progress-shimmer"/>}</div></div>
          {state.stage === 'generating' && <small className="mt-1.5 block text-[10px] text-slate-500">الذكاء الاصطناعي يُنشئ الأسئلة؛ النسبة تتحدث عند اكتمال المرحلة.</small>}
        </>}
      </div>
      {!running && <button type="button" onClick={onOpenTests} className="hidden shrink-0 items-center gap-1 rounded-xl bg-teal px-3 py-2 text-[11px] font-bold text-white sm:inline-flex"><Trophy size={14}/>الاختبارات</button>}
    </div>
    {!running && <button type="button" onClick={onOpenTests} className="mt-3 flex min-h-10 w-full items-center justify-center gap-2 rounded-xl bg-teal px-3 py-2 text-xs font-bold text-white sm:hidden"><Trophy size={15}/>العودة إلى اختباراتي</button>}
  </aside>;
}
