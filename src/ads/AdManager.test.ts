import { afterEach, describe, expect, it, vi } from 'vitest';
import { ExamAdGate, LectureAdGate, setServiceAdProvider } from './AdManager';

afterEach(() => {
  setServiceAdProvider(null);
  vi.restoreAllMocks();
});

describe('service ad gates', () => {
  it('continues when no verified service-ad provider is configured', async () => {
    const action = vi.fn(() => 'continued');

    await expect(ExamAdGate(action)).resolves.toBe('continued');
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('waits for the lecture provider attempt before continuing', async () => {
    let finishProvider!: () => void;
    const provider = vi.fn(() => new Promise<void>(resolve => { finishProvider = resolve; }));
    const order: string[] = [];
    setServiceAdProvider(provider);

    const gate = LectureAdGate(() => { order.push('continue'); });
    expect(provider).toHaveBeenCalledWith('lecture', expect.any(AbortSignal));
    expect(order).toEqual([]);

    finishProvider();
    await gate;
    expect(order).toEqual(['continue']);
  });

  it('fails open when the provider rejects', async () => {
    const provider = vi.fn(async () => { throw new Error('network unavailable'); });
    const action = vi.fn(() => 'continued');
    setServiceAdProvider(provider);

    await expect(LectureAdGate(action)).resolves.toBe('continued');
    expect(provider).toHaveBeenCalledWith('lecture', expect.any(AbortSignal));
    expect(action).toHaveBeenCalledTimes(1);
  });
});
