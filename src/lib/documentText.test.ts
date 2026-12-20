import { Buffer } from 'buffer';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { parsePptMock } = vi.hoisted(() => ({ parsePptMock: vi.fn() }));

vi.mock('@jose.espana/docstream/dist/parsers/legacy/ppt.js', () => ({ parsePpt: parsePptMock }));
vi.mock('./pdfText', () => ({ extractPdfText: vi.fn() }));

import { DOCUMENT_FILE_ACCEPT, DOCUMENT_FILE_LABEL, extractDocumentText } from './documentText';

class TestDOMParser {
  parseFromString() {
    return { getElementsByTagNameNS: () => [{ textContent: 'محتوى شريحة PPTX' }] };
  }
}

describe('PowerPoint document support', () => {
  beforeEach(() => {
    parsePptMock.mockReset();
    vi.stubGlobal('DOMParser', TestDOMParser);
  });

  it('offers both legacy PPT and modern PPTX in the file picker', () => {
    expect(DOCUMENT_FILE_ACCEPT.powerpoint).toContain('.ppt,');
    expect(DOCUMENT_FILE_ACCEPT.powerpoint).toContain('.pptx,');
    expect(DOCUMENT_FILE_LABEL.powerpoint).toBe('PowerPoint (PPT/PPTX)');
  });

  it('extracts slide text from a legacy PPT file', async () => {
    parsePptMock.mockResolvedValue({
      content: [{ type: 'slide', text: 'عنوان الشريحة\nمحتوى الاختبار' }],
      toText: () => 'عنوان الشريحة\nمحتوى الاختبار',
    });

    const file = new File([Uint8Array.from([1, 2, 3])], 'lecture.PPT', { type: 'application/vnd.ms-powerpoint' });
    const result = await extractDocumentText(file, 'powerpoint');

    expect(parsePptMock).toHaveBeenCalledOnce();
    expect(Buffer.isBuffer(parsePptMock.mock.calls[0][0])).toBe(true);
    expect(result).toEqual({ text: 'شريحة 1: عنوان الشريحة\nمحتوى الاختبار', pages: 1 });
  });

  it('extracts slide text from a modern PPTX file', async () => {
    const JSZip = (await import('jszip')).default;
    const zip = new JSZip();
    zip.file('ppt/slides/slide1.xml', '<p:sld><a:t>Ignored by test DOM</a:t></p:sld>');
    const file = new File([await zip.generateAsync({ type: 'arraybuffer' })], 'lecture.pptx', {
      type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    });

    const result = await extractDocumentText(file, 'powerpoint');

    expect(parsePptMock).not.toHaveBeenCalled();
    expect(result).toEqual({ text: 'شريحة 1: محتوى شريحة PPTX', pages: 1 });
  });

  it('rejects PowerPoint files when another document type is selected', async () => {
    const file = new File([Uint8Array.from([1])], 'lecture.ppt', { type: 'application/vnd.ms-powerpoint' });
    await expect(extractDocumentText(file, 'word')).rejects.toThrow('Word (DOCX)');
  });
});
