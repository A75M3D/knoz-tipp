import { describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { MouseEvent } from 'react';
import ExternalExamLaunch from './ExternalExamLaunch';

describe('ExternalExamLaunch UI', () => {
  it('renders the saved HTTPS form link as a direct protected anchor for mobile browsers', () => {
    const html = renderToStaticMarkup(<ExternalExamLaunch url="https://docs.google.com/forms/d/e/example/viewform"/>);
    expect(html).toContain('href="https://docs.google.com/forms/d/e/example/viewform"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('ابدأ الامتحان');
  });

  it('does not render an active start link for an invalid external URL', () => {
    const html = renderToStaticMarkup(<ExternalExamLaunch url="javascript:alert(1)"/>);
    expect(html).not.toContain('<a ');
    expect(html).toContain('عنوان الامتحان غير صالح');
  });

  it('forwards launch clicks so the caller can enforce a live subscription', () => {
    const onLaunch = vi.fn();
    const anchor = ExternalExamLaunch({ url: 'https://docs.google.com/forms/d/e/example/viewform', onLaunch });
    const event = { preventDefault: vi.fn() } as unknown as MouseEvent<HTMLAnchorElement>;
    anchor.props.onClick?.(event);
    expect(onLaunch).toHaveBeenCalledWith(event);
  });
});
