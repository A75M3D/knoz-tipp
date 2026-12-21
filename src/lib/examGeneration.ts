import { generateExamFromText, type GeneratedExam } from './aiExam';
import { extractDocumentText, type DocumentFileType } from './documentText';
import { readLocalStudentExam, saveLocalStudentExam, type LocalStudentExam } from './privateExamStorage';

export type ExamGenerationStage = 'identifying' | 'extracting' | 'generating' | 'saving' | 'restoring' | 'completed' | 'error';
export type ExamGenerationSnapshot = {
  status: 'idle' | 'running' | 'completed' | 'error';
  jobId: string | null;
  progress: number;
  completedMilestones: number;
  totalMilestones: number;
  completedFiles: number;
  totalFiles: number;
  currentFile: string;
  stage: ExamGenerationStage | null;
  message: string;
  error: string;
};

const INITIAL_SNAPSHOT: ExamGenerationSnapshot = {
  status: 'idle', jobId: null, progress: 0, completedMilestones: 0, totalMilestones: 0,
  completedFiles: 0, totalFiles: 0, currentFile: '', stage: null, message: '', error: '',
};
// Per file: identify 10%, extract 20%, generate 60%, save 10%; generation stays honest without token-level streaming.
const FILE_STAGE_WEIGHTS = [0.1, 0.2, 0.6, 0.1] as const;

let snapshot = INITIAL_SNAPSHOT;
const listeners = new Set<() => void>();

export function getExamGenerationSnapshot() { return snapshot; }
export function subscribeToExamGeneration(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function publish(patch: Partial<ExamGenerationSnapshot>) {
  snapshot = { ...snapshot, ...patch };
  listeners.forEach(listener => listener());
}

export function clearExamGenerationNotice() {
  if (snapshot.status === 'running') return;
  snapshot = INITIAL_SNAPSHOT;
  listeners.forEach(listener => listener());
}

function errorMessage(cause: unknown) {
  return cause instanceof Error ? cause.message : 'تعذر تحليل الملفات وإنشاء الاختبارات.';
}

function readFileWithProgress(file: File, onProgress: (ratio: number) => void): Promise<ArrayBuffer> {
  if (typeof FileReader === 'undefined') return file.arrayBuffer().then(buffer => { onProgress(1); return buffer; });
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onprogress = event => {
      if (event.lengthComputable && event.total > 0) onProgress(Math.min(1, event.loaded / event.total));
    };
    reader.onload = () => {
      if (reader.result instanceof ArrayBuffer) { onProgress(1); resolve(reader.result); }
      else reject(new Error('تعذرت قراءة بيانات الملف المحدد.'));
    };
    reader.onerror = () => reject(reader.error || new Error('تعذرت قراءة بيانات الملف المحدد.'));
    reader.onabort = () => reject(new Error('تم إيقاف قراءة الملف قبل اكتمالها.'));
    reader.readAsArrayBuffer(file);
  });
}

async function documentId(file: File, ownerUid: string, onReadProgress: (ratio: number) => void) {
  const content = await readFileWithProgress(file, onReadProgress);
  const digest = await crypto.subtle.digest('SHA-256', content);
  return Array.from(new Uint8Array(digest)).map(byte => byte.toString(16).padStart(2, '0')).join('');
}

type StartExamGenerationOptions = {
  ownerUid: string;
  documentType: DocumentFileType;
  difficulty: 'easy' | 'medium' | 'hard';
};

/** Runs independently of page components so SPA navigation cannot unmount or cancel the job. */
export async function startExamGeneration(files: File[], { ownerUid, documentType, difficulty }: StartExamGenerationOptions): Promise<LocalStudentExam[]> {
  if (snapshot.status === 'running') throw new Error('هناك عملية إنشاء اختبار جارية بالفعل.');
  if (!files.length) return [];

  let completedMilestones = 0;
  const totalMilestones = files.length * FILE_STAGE_WEIGHTS.length;
  const generated: LocalStudentExam[] = [];
  const jobId = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

  const updateProgress = (patch: Partial<ExamGenerationSnapshot>, activeMilestoneProgress = 0) => {
    const boundedProgress = Math.max(0, Math.min(1, activeMilestoneProgress));
    const completedFiles = Math.floor(completedMilestones / FILE_STAGE_WEIGHTS.length);
    const stageIndex = completedMilestones % FILE_STAGE_WEIGHTS.length;
    const completedStageWeight = FILE_STAGE_WEIGHTS.slice(0, stageIndex).reduce((total, weight) => total + weight, 0);
    const completedWork = completedFiles + completedStageWeight + boundedProgress * FILE_STAGE_WEIGHTS[stageIndex];
    const progress = Math.floor((completedWork / files.length) * 100);
    publish({ ...patch, completedMilestones, totalMilestones, progress });
  };
  const completeMilestone = () => { completedMilestones += 1; };

  publish({
    ...INITIAL_SNAPSHOT, status: 'running', jobId, totalFiles: files.length, totalMilestones,
    currentFile: files[0].name, stage: 'identifying', message: 'جارٍ تجهيز الملفات المختارة.',
  });

  try {
    for (const [index, file] of files.entries()) {
      const common = { completedFiles: index, totalFiles: files.length, currentFile: file.name };
      updateProgress({ ...common, stage: 'identifying', message: `جارٍ التحقق من الملف ${index + 1} من ${files.length}: ${file.name}` });
      const id = await documentId(file, ownerUid, ratio => updateProgress({
        ...common, stage: 'identifying', message: `جارٍ قراءة الملف ${file.name}: ${Math.round(ratio * 100)}% من بياناته.`,
      }, ratio));
      completeMilestone();
      updateProgress({ ...common, stage: 'extracting', message: `تم التعرف على الملف؛ جارٍ استخراج محتواه (${index + 1} من ${files.length}).` });

      const stored = readLocalStudentExam(localStorage, ownerUid, id);
      if (stored && stored.exam.difficulty === difficulty) {
        generated.push(stored);
        completeMilestone();
        completeMilestone();
        updateProgress({ ...common, stage: 'restoring', message: `وُجد اختبار محفوظ مطابق للملف ${index + 1} من ${files.length}؛ جارٍ استعادته.` });
        completeMilestone();
        publish({
          status: 'running', ...common, stage: 'restoring', message: `تم استعادة الاختبار المحفوظ: ${file.name}`,
          completedFiles: index + 1, completedMilestones, totalMilestones,
          progress: Math.floor((completedMilestones / totalMilestones) * 100),
        });
        continue;
      }

      const extracted = await extractDocumentText(file, documentType);
      completeMilestone();
      updateProgress({ ...common, stage: 'generating', message: `اكتمل استخراج المحتوى؛ يجري إنشاء أسئلة الملف ${index + 1} من ${files.length}.` });
      // The model endpoint does not stream token-level progress. Keep the percentage fixed at
      // completed milestones and animate only the active stage instead of inventing a timer.
      const exam: GeneratedExam = await generateExamFromText(extracted.text, 10, difficulty);
      completeMilestone();
      updateProgress({ ...common, stage: 'saving', message: `اكتمل إنشاء الأسئلة؛ جارٍ حفظ الاختبار ${index + 1} من ${files.length}.` });
      const now = new Date().toISOString();
      const record: LocalStudentExam = {
        id, ownerUid, name: file.name, size: file.size, exam,
        attempts: stored?.attempts || [], answers: stored?.answers || [],
        createdAt: stored?.createdAt || now, updatedAt: now,
      };
      saveLocalStudentExam(localStorage, record);
      generated.push(record);
      completeMilestone();
      publish({
        status: 'running', ...common, stage: 'saving', message: `حُفظ الاختبار ${index + 1} من ${files.length}: ${file.name}`,
        completedFiles: index + 1, completedMilestones, totalMilestones,
        progress: Math.floor((completedMilestones / totalMilestones) * 100),
      });
    }

    publish({
      status: 'completed', jobId, progress: 100, completedMilestones: totalMilestones, totalMilestones,
      completedFiles: files.length, totalFiles: files.length, currentFile: '', stage: 'completed', error: '',
      message: `اكتمل إنشاء أو استعادة ${generated.length} اختبار${generated.length === 1 ? '' : 'ات'} وحُفظت النتائج على هذا الجهاز.`,
    });
    return generated;
  } catch (cause) {
    const error = errorMessage(cause);
    publish({
      status: 'error', jobId, completedMilestones, totalMilestones,
      completedFiles: generated.length, totalFiles: files.length, currentFile: snapshot.currentFile,
      stage: 'error', error, message: `توقف العمل عند ${generated.length} من ${files.length} ملفاً. الاختبارات المحفوظة مسبقاً باقية على هذا الجهاز.`,
      progress: Math.floor((completedMilestones / totalMilestones) * 100),
    });
    throw cause;
  }
}
