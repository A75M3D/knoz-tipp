export function selectFilesWithinQuota<T>(files: readonly T[], remaining: number, maxFiles: number) {
  const quotaLimit = Number.isFinite(remaining) ? Math.max(0, Math.floor(remaining)) : 0;
  const configuredLimit = Number.isFinite(maxFiles) ? Math.max(0, Math.floor(maxFiles)) : 0;
  const count = Math.min(files.length, quotaLimit, configuredLimit);
  return { selected: files.slice(0, count), omitted: files.length - count };
}
