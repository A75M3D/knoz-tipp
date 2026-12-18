type PromiseResolvers<T> = {
  promise: Promise<T>;
  resolve: (value: T | PromiseLike<T>) => void;
  reject: (reason?: unknown) => void;
};

type PromiseConstructorWithResolvers = PromiseConstructor & {
  withResolvers?: <T>() => PromiseResolvers<T>;
};

const PromiseWithResolvers = Promise as PromiseConstructorWithResolvers;

function createFallbackPromiseResolvers<T>(): PromiseResolvers<T> {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });
  return { promise, resolve, reject };
}

export function withPromiseResolvers<T>(): PromiseResolvers<T> {
  return PromiseWithResolvers.withResolvers?.<T>() || createFallbackPromiseResolvers<T>();
}

if (!PromiseWithResolvers.withResolvers) {
  PromiseWithResolvers.withResolvers = createFallbackPromiseResolvers;
}
