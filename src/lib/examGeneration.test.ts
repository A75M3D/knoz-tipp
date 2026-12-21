import { afterEach, describe, expect, it, vi } from 'vitest';
import { generateExamFromText, type GeneratedExam } from './aiExam';
import { extractDocumentText } from './documentText';
import { readLocalStudentExam, saveLocalStudentExam } from './privateExamStorage';
import { clearExamGenerationNotice, getExamGenerationSnapshot, startExamGeneration, subscribeToExamGeneration } from './examGeneration';

vi.mock('./aiExam', () => ({ generateExamFromText: vi.fn() }));
vi.mock('./documentText', () => ({ extractDocumentText: vi.fn() }));
vi.mock('./privateExamStorage', () => ({ readLocalStudentExam: vi.fn(), saveLocalStudentExam: vi.fn() }));

afterEach(() => {
  clearExamGenerationNotice();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('exam generation lifecycle', () => {
  it('continues after the page unsubscribes and exposes the completed result to a later page', async () => {
    let finishModelRequest: ((exam: GeneratedExam) => void) | undefined;
    let resumeReading: () => void = () => {};
    let reportHalfRead: () => void = () => {};
    const halfRead = new Promise<void>(resolve => { reportHalfRead = resolve; });
    class ControlledFileReader {
      result: ArrayBuffer | string | null = null;
      error: DOMException | null = null;
      onprogress: ((event: ProgressEvent<FileReader>) => unknown) | null = null;
      onload: ((event: ProgressEvent<FileReader>) => unknown) | null = null;
      onerror: ((event: ProgressEvent<FileReader>) => unknown) | null = null;
      onabort: ((event: ProgressEvent<FileReader>) => unknown) | null = null;
      readAsArrayBuffer(file: Blob) {
        this.onprogress?.({ lengthComputable: true, loaded: file.size / 2, total: file.size } as ProgressEvent<FileReader>);
        reportHalfRead();
        void (async () => {
          await new Promise<void>(resolve => { resumeReading = resolve; });
          this.result = await file.arrayBuffer();
          this.onprogress?.({ lengthComputable: true, loaded: file.size, total: file.size } as ProgressEvent<FileReader>);
          this.onload?.({} as ProgressEvent<FileReader>);
        })();
      }
      abort() {}
    }
    vi.stubGlobal('FileReader', ControlledFileReader);
    const modelResponse = new Promise<GeneratedExam>(resolve => { finishModelRequest = resolve; });
    vi.mocked(generateExamFromText).mockReturnValue(modelResponse);
    vi.mocked(extractDocumentText).mockResolvedValue({ text: 'lecture contents', pages: 1 });
    vi.mocked(readLocalStudentExam).mockReturnValue(null);
    vi.mocked(saveLocalStudentExam).mockImplementation(() => undefined);
    vi.stubGlobal('localStorage', {});

    const file = new File(['12345678'], 'lecture.pdf', { type: 'application/pdf' });
    const progressHistory: number[] = [];
    const updates = vi.fn(() => progressHistory.push(getExamGenerationSnapshot().progress));
    const unsubscribe = subscribeToExamGeneration(updates);
    const job = startExamGeneration([file], { ownerUid: 'student-1', documentType: 'pdf', difficulty: 'medium' });

    expect(getExamGenerationSnapshot().status).toBe('running');
    expect(getExamGenerationSnapshot().stage).toBe('identifying');
    expect(progressHistory[0]).toBe(0);
    await halfRead;
    expect(getExamGenerationSnapshot().progress).toBe(5);
    expect(getExamGenerationSnapshot().message).toContain('50% من بياناته');
    resumeReading();
    await vi.waitFor(() => expect(getExamGenerationSnapshot().stage).toBe('generating'));
    expect(getExamGenerationSnapshot().status).toBe('running');
    expect(getExamGenerationSnapshot().progress).toBe(30);
    unsubscribe(); // Simulates StudentExamStudio unmounting during SPA navigation.
    expect(getExamGenerationSnapshot().status).toBe('running');

    finishModelRequest?.({ questions: [], difficulty: 'medium' });
    await expect(job).resolves.toHaveLength(1);

    const unsubscribeLaterPage = subscribeToExamGeneration(() => undefined);
    expect(getExamGenerationSnapshot().status).toBe('completed');
    expect(getExamGenerationSnapshot().progress).toBe(100);
    unsubscribeLaterPage();
    expect(updates).toHaveBeenCalled();
  });
});
