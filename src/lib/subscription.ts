export type SubscriptionInvoice = {
  id: string;
  invoiceNumber: string;
  studentId: string;
  studentName: string;
  planMonths: number;
  amount: number;
  currency: string;
  issuedAt: string;
  startsAt: string;
  endsAt: string;
  status: 'paid' | 'pending' | 'expired';
};

export type SubscriptionRequest = {
  id: string;
  studentId: string;
  studentName: string;
  planMonths: number;
  paymentReference: string;
  note: string;
  createdAt: string;
  status: 'pending' | 'approved' | 'rejected';
  invoice?: SubscriptionInvoice;
};

export function invoiceKey(uid: string) { return `knooz-invoice-${uid}`; }
export function requestsKey() { return 'knooz-subscription-requests'; }
export function readInvoice(uid: string): SubscriptionInvoice | null {
  try {
    const value = JSON.parse(localStorage.getItem(invoiceKey(uid)) || 'null') as SubscriptionInvoice | null;
    return value && typeof value.endsAt === 'string' && value.status === 'paid' ? value : null;
  } catch { return null; }
}
export function toIsoDate(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string' || typeof value === 'number') {
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date.toISOString() : '';
  }
  if (value && typeof value === 'object') {
    const candidate = value as { toDate?: () => Date; seconds?: number };
    if (typeof candidate.toDate === 'function') {
      const date = candidate.toDate();
      return date instanceof Date && Number.isFinite(date.getTime()) ? date.toISOString() : '';
    }
    if (typeof candidate.seconds === 'number') return new Date(candidate.seconds * 1000).toISOString();
  }
  return '';
}
export function isSubscriptionWindowActive(startsAtValue: string | null | undefined, endsAtValue: string | null | undefined, now = Date.now()) {
  const startsAt = startsAtValue ? new Date(startsAtValue).getTime() : NaN;
  const endsAt = endsAtValue ? new Date(endsAtValue).getTime() : NaN;
  return Number.isFinite(startsAt) && startsAt <= now && Number.isFinite(endsAt) && endsAt > now;
}
export function isSubscriptionActive(invoice: SubscriptionInvoice | null, now = Date.now()) {
  return Boolean(invoice && invoice.status === 'paid' && isSubscriptionWindowActive(invoice.startsAt, invoice.endsAt, now));
}
export function makeInvoice(input: Omit<SubscriptionInvoice, 'id'|'invoiceNumber'|'issuedAt'|'status'>): SubscriptionInvoice { const issuedAt = new Date().toISOString(); const invoiceNumber = `KNOZ-${issuedAt.slice(0, 10).replace(/-/g, '')}-${Math.floor(1000 + Math.random() * 9000)}`; return { ...input, id: `${Date.now()}`, invoiceNumber, issuedAt, status: 'paid' }; }
export function readRequests(): SubscriptionRequest[] { try { return JSON.parse(localStorage.getItem(requestsKey()) || '[]'); } catch { return []; } }
export function saveRequests(requests: SubscriptionRequest[]) { localStorage.setItem(requestsKey(), JSON.stringify(requests)); }
export function formatDate(value: string) { return new Intl.DateTimeFormat('ar', { dateStyle: 'medium' }).format(new Date(value)); }

export async function downloadInvoicePdf(invoice: SubscriptionInvoice, logoUrl: string) {
  const mod = await import('html2pdf.js');
  const pdf = (mod as any).default || mod;
  const element = document.createElement('div');
  element.dir = 'rtl';
  element.style.cssText = 'width:794px;background:#fff;padding:48px;color:#173f4a;font-family:Arial,sans-serif;';
  element.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #078c97;padding-bottom:24px"><div><h1 style="font-size:32px;margin:0">كنوز طب</h1><p>فاتورة اشتراك تعليمية</p></div><img src="${logoUrl}" style="width:80px;height:80px;object-fit:contain" /></div><div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-top:32px"><div style="border:1px solid #dcefee;border-radius:8px;padding:16px"><b>بيانات الطالب</b><p>الاسم: ${invoice.studentName}</p><p>المعرف: ${invoice.studentId}</p></div><div style="border:1px solid #dcefee;border-radius:8px;padding:16px"><b>بيانات الفاتورة</b><p>الرقم: ${invoice.invoiceNumber}</p><p>تاريخ الإصدار: ${formatDate(invoice.issuedAt)}</p></div></div><table style="margin-top:32px;width:100%;border-collapse:collapse;text-align:center"><thead><tr style="background:#078c97;color:#fff"><th style="padding:12px">الخدمة</th><th style="padding:12px">المدة</th><th style="padding:12px">المبلغ</th></tr></thead><tbody><tr><td style="border:1px solid #dcefee;padding:12px">اشتراك منصة كنوز طب</td><td style="border:1px solid #dcefee;padding:12px">${invoice.planMonths} شهر</td><td style="border:1px solid #dcefee;padding:12px">${invoice.amount} ${invoice.currency}</td></tr></tbody></table><div style="margin-top:32px;padding:16px;background:#e7f6f3;border-radius:8px"><b>فترة الصلاحية:</b> من ${formatDate(invoice.startsAt)} إلى ${formatDate(invoice.endsAt)}</div><p style="margin-top:100px;border-top:1px solid #dcefee;padding-top:16px;text-align:center;color:#64748b;font-size:12px">هذه فاتورة إلكترونية صادرة من منصة كنوز طب</p>`;
  document.body.appendChild(element);
  await pdf().set({ margin: 0, filename: `${invoice.invoiceNumber}.pdf`, image: { type: 'jpeg', quality: 0.98 }, html2canvas: { scale: 2, useCORS: true }, jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' } }).from(element).save();
  element.remove();
}
