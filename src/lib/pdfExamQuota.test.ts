import { describe, expect, it } from 'vitest';
import { selectFilesWithinQuota } from './pdfExamQuota';

describe('selectFilesWithinQuota', () => {
  it('limits selected files to both the remaining quota and configured maximum', () => {
    expect(selectFilesWithinQuota(['a', 'b', 'c', 'd'], 2, 5)).toEqual({ selected: ['a', 'b'], omitted: 2 });
    expect(selectFilesWithinQuota(['a', 'b', 'c', 'd', 'e', 'f'], 9, 5)).toEqual({ selected: ['a', 'b', 'c', 'd', 'e'], omitted: 1 });
  });

  it('selects nothing for exhausted or invalid quotas', () => {
    expect(selectFilesWithinQuota(['a', 'b'], 0, 5)).toEqual({ selected: [], omitted: 2 });
    expect(selectFilesWithinQuota(['a', 'b'], Number.NaN, 5)).toEqual({ selected: [], omitted: 2 });
  });
});
