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
    const modelResponse = new Promise<GeneratedExam>(resolve => { finishModelRequest = resolve; });
    vi.mocked(generateExamFromText).mockReturnValue(modelResponse);
    vi.mocked(extractDocumentText).mockResolvedValue({ text: 'lecture contents', pages: 1 });
    vi.mocked(readLocalStudentExam).mockReturnValue(null);
    vi.mocked(saveLocalStudentExam).mockImplementation(() => undefined);
    vi.stubGlobal('localStorage', {});

    const file = new File(['lecture'], 'lecture.pdf', { type: 'application/pdf' });
    const updates = vi.fn();
    const unsubscribe = subscribeToExamGeneration(updates);
    const job = startExamGeneration([file], { ownerUid: 'student-1', documentType: 'pdf', difficulty: 'medium' });

    await vi.waitFor(() => expect(getExamGenerationSnapshot().stage).toBe('generating'));
    expect(getExamGenerationSnapshot().status).toBe('running');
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
