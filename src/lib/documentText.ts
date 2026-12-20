import { Buffer } from 'buffer';
import { extractPdfText } from './pdfText';

export type DocumentFileType = 'pdf' | 'word' | 'powerpoint';

export const DOCUMENT_FILE_ACCEPT: Record<DocumentFileType, string> = {
  pdf: '.pdf,application/pdf',
  word: '.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  powerpoint: '.ppt,.pptx,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation',
};

export const DOCUMENT_FILE_LABEL: Record<DocumentFileType, string> = {
  pdf: 'PDF',
  word: 'Word (DOCX)',
  powerpoint: 'PowerPoint (PPT/PPTX)',
};

function hasExtension(file: File, extensions: string[]) {
  const name = file.name.toLowerCase();
  return extensions.some(extension => name.endsWith(extension));
}

function validateFileType(file: File, type: DocumentFileType) {
  const valid = type === 'pdf'
    ? file.type === 'application/pdf' || hasExtension(file, ['.pdf'])
    : type === 'word'
      ? hasExtension(file, ['.docx'])
      : hasExtension(file, ['.ppt', '.pptx']);
  if (!valid) throw new Error(`اختر ملفاً من نوع ${DOCUMENT_FILE_LABEL[type]} بعد تحديد نوع الملف الصحيح.`);
}

async function extractWordText(file: File) {
  const mammoth = await import('mammoth/mammoth.browser');
  const result = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
  const text = result.value.replace(/\s+/g, ' ').trim();
  if (!text) throw new Error('هذا الملف لا يحتوي نصاً قابلاً للاستخراج.');
  return { text, pages: 1 };
}

async function extractLegacyPowerPointText(file: File) {
  const runtime = globalThis as typeof globalThis & { Buffer?: typeof Buffer };
  const previousBuffer = runtime.Buffer;
  if (!previousBuffer) runtime.Buffer = Buffer;

  try {
    const { parsePpt } = await import('@jose.espana/docstream/dist/parsers/legacy/ppt.js');
    const options = { newlineDelimiter: '\n' } as Parameters<typeof parsePpt>[1];
    const presentation = await parsePpt(Buffer.from(await file.arrayBuffer()), options);
    const slides = presentation.content
      .filter(node => node.type === 'slide' && node.text?.trim())
      .map((node, index) => `شريحة ${index + 1}: ${node.text?.trim() || ''}`);
    const text = (slides.length ? slides.join('\n\n') : presentation.toText()).trim();
    if (!text) throw new Error('هذا الملف لا يحتوي نصاً قابلاً للاستخراج.');
    return { text, pages: slides.length || 1 };
  } finally {
    if (!previousBuffer) Reflect.deleteProperty(runtime, 'Buffer');
  }
}

async function extractPowerPointText(file: File) {
  if (hasExtension(file, ['.ppt'])) return extractLegacyPowerPointText(file);

  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(await file.arrayBuffer());
  const slideNames = Object.keys(zip.files)
    .filter(name => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => Number(a.match(/slide(\d+)/i)?.[1] || 0) - Number(b.match(/slide(\d+)/i)?.[1] || 0));
  const pages = slideNames.map((name, index) => {
    const xml = zip.files[name];
    return xml.async('string').then(value => {
      const document = new DOMParser().parseFromString(value, 'application/xml');
      const text = Array.from(document.getElementsByTagNameNS('*', 't')).map(node => node.textContent || '').join(' ').replace(/\s+/g, ' ').trim();
      return text ? `شريحة ${index + 1}: ${text}` : '';
    });
  });
  const extractedPages = (await Promise.all(pages)).filter(Boolean);
  const text = extractedPages.join('\n\n').trim();
  if (!text) throw new Error('هذا الملف لا يحتوي نصاً قابلاً للاستخراج.');
  return { text, pages: slideNames.length };
}

export async function extractDocumentText(file: File, type: DocumentFileType) {
  validateFileType(file, type);
  if (type === 'pdf') return extractPdfText(file);
  if (type === 'word') return extractWordText(file);
  return extractPowerPointText(file);
}
