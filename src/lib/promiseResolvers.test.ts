import { afterEach, describe, expect, it } from 'vitest';
import { withPromiseResolvers } from './promiseResolvers';

describe('Promise resolver browser compatibility', () => {
  const promiseConstructor = Promise as PromiseConstructor & { withResolvers?: <T>() => { promise: Promise<T>; resolve: (value: T | PromiseLike<T>) => void; reject: (reason?: unknown) => void } };
  const original = promiseConstructor.withResolvers;

  afterEach(() => {
    promiseConstructor.withResolvers = original;
  });

  it('returns promise, resolve, and reject functions', async () => {
    const result = withPromiseResolvers<number>();
    expect(result.promise).toBeInstanceOf(Promise);
    expect(typeof result.resolve).toBe('function');
    expect(typeof result.reject).toBe('function');
    result.resolve(42);
    await expect(result.promise).resolves.toBe(42);
  });

  it('uses the fallback when Promise.withResolvers is unavailable', async () => {
    promiseConstructor.withResolvers = undefined;
    const result = withPromiseResolvers<string>();
    result.reject(new Error('fallback rejection'));
    await expect(result.promise).rejects.toThrow('fallback rejection');
  });
});
