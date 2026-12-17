export type PdfExamGenerationState = {
  id: string;
  ownerUid: string;
  total: number;
  completed: number;
  currentFile: string;
  status: 'running' | 'completed' | 'failed' | 'cancelled';
  error?: string;
};

type RunningJob = PdfExamGenerationState & { cancelled: boolean };
type JobRunner = (context: { update: (completed: number, currentFile?: string) => void; isCancelled: () => boolean }) => Promise<void>;

const STORAGE_KEY = 'knooz-pdf-exam-generation';
let activeJob: RunningJob | null = null;
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach(listener => listener());
}

function persist(job: PdfExamGenerationState | null) {
  if (job) localStorage.setItem(STORAGE_KEY, JSON.stringify(job));
  else localStorage.removeItem(STORAGE_KEY);
}

export function getPdfExamGeneration(ownerUid: string): PdfExamGenerationState | null {
  if (activeJob?.ownerUid === ownerUid) return { ...activeJob };
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') as PdfExamGenerationState | null;
    return saved?.ownerUid === ownerUid ? saved : null;
  } catch {
    return null;
  }
}

export function subscribePdfExamGeneration(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function startPdfExamGeneration(ownerUid: string, total: number, run: JobRunner) {
  if (activeJob?.status === 'running') throw new Error('يوجد توليد اختبار قيد التنفيذ. يمكنك إلغاؤه أولاً إذا أردت.');
  const job: RunningJob = { id: `${ownerUid}-${Date.now()}`, ownerUid, total, completed: 0, currentFile: '', status: 'running', cancelled: false };
  activeJob = job;
  persist(job);
  notify();
  const promise = run({
    update: (completed, currentFile = '') => {
      if (!activeJob || activeJob.id !== job.id) return;
      activeJob = { ...activeJob, completed, currentFile };
      persist(activeJob);
      notify();
    },
    isCancelled: () => Boolean(activeJob?.id === job.id && activeJob.cancelled),
  }).then(() => {
    if (!activeJob || activeJob.id !== job.id) return;
    activeJob = { ...activeJob, status: activeJob.cancelled ? 'cancelled' : 'completed', currentFile: '' };
    persist(activeJob);
    notify();
  }).catch(error => {
    if (!activeJob || activeJob.id !== job.id) return;
    activeJob = { ...activeJob, status: activeJob.cancelled ? 'cancelled' : 'failed', currentFile: '', error: error instanceof Error ? error.message : 'تعذر إنشاء الاختبار.' };
    persist(activeJob);
    notify();
  });
  return { id: job.id, promise };
}

export function cancelPdfExamGeneration(ownerUid: string) {
  if (!activeJob || activeJob.ownerUid !== ownerUid || activeJob.status !== 'running') return false;
  activeJob = { ...activeJob, cancelled: true, status: 'cancelled', currentFile: '' };
  persist(activeJob);
  notify();
  return true;
}

export function clearPdfExamGeneration(ownerUid: string) {
  const job = getPdfExamGeneration(ownerUid);
  if (!job || job.status === 'running') return;
  if (activeJob?.ownerUid === ownerUid) activeJob = null;
  persist(null);
  notify();
}
