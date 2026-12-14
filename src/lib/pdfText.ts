import * as pdfjsLib from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = workerUrl;

export async function extractPdfText(file: File) {
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) throw new Error('اختر ملف PDF فقط.');
  const bytes = new Uint8Array(await file.arrayBuffer());
  const document = await pdfjsLib.getDocument({ data: bytes }).promise;
  const pages: string[] = [];
  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
    const page = await document.getPage(pageNumber);
    const content = await page.getTextContent();
    const text = content.items.map(item => 'str' in item ? item.str : '').join(' ').replace(/\s+/g, ' ').trim();
    pages.push(text ? `صفحة ${pageNumber}: ${text}` : `صفحة ${pageNumber}: [لا يوجد نص قابل للاستخراج]`);
  }
  const text = pages.filter(page => !page.endsWith('[لا يوجد نص قابل للاستخراج]')).join('\n\n').trim();
  if (!text) throw new Error('هذا الملف لا يحتوي نصًا قابلًا للاستخراج. قد يكون PDF ممسوحًا ضوئيًا أو فارغًا.');
  return { text, pages: document.numPages };
}
