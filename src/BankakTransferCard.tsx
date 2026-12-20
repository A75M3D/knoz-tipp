import { useState } from 'react';
import { Check, Copy, Landmark } from 'lucide-react';

const BANKAK_ACCOUNT = '8386766';
const BENEFICIARY_NAME = 'عابدة إسماعيل علي الشيخ';

export default function BankakTransferCard({ compact = false }: { compact?: boolean }) {
  const [copied, setCopied] = useState(false);

  const copyAccount = async () => {
    try {
      await navigator.clipboard.writeText(BANKAK_ACCOUNT);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };

  return <section className={`relative overflow-hidden rounded-2xl border border-[#eadab3] bg-gradient-to-br from-[#fffdf7] via-white to-[#fff7e4] ${compact ? 'p-4' : 'p-5 sm:p-6'}`} aria-labelledby="bankak-payment-title">
    <div className="pointer-events-none absolute -left-10 -top-12 h-36 w-36 rounded-full bg-[#f6e8bf]/40 blur-2xl" aria-hidden="true" />
    <div className="relative">
      <div className="flex items-center gap-2 text-[#8b6519]">
        <Landmark size={18} aria-hidden="true" />
        <span className="text-xs font-extrabold">بيانات التحويل</span>
      </div>
      <div className="mt-4 flex items-center gap-3">
        <img src={`${import.meta.env.BASE_URL}bankak-logo.png`} alt="شعار تطبيق بنكك" className="h-14 w-14 shrink-0 rounded-2xl border border-[#f0e5ca] bg-white object-contain p-1 shadow-sm" />
        <div className="min-w-0 flex-1">
          <h3 id="bankak-payment-title" className="font-display text-base font-extrabold text-deep">بنك الخرطوم · بنكك</h3>
          <p className="mt-1 text-xs text-slate-500">حوّل رسوم الاشتراك إلى الحساب التالي</p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#eee3c7] bg-white/90 p-3">
        <div>
          <span className="block text-[10px] font-bold text-slate-500">رقم الحساب</span>
          <b dir="ltr" className="mt-1 block font-mono text-xl tracking-[.12em] text-[#075665]" data-copy-allowed="true">{BANKAK_ACCOUNT}</b>
        </div>
        <button type="button" onClick={() => void copyAccount()} data-copy-allowed="true" className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#dcefee] bg-[#f6fbfa] px-3 py-2 text-xs font-bold text-deep transition hover:bg-mint" aria-label={copied ? 'تم نسخ رقم الحساب' : 'نسخ رقم الحساب'}>
          {copied ? <Check size={15} /> : <Copy size={15} />}{copied ? 'تم النسخ' : 'نسخ الرقم'}
        </button>
      </div>
      <p className="mt-3 text-xs leading-6 text-slate-600"><b className="text-deep">اسم المستفيد:</b> {BENEFICIARY_NAME}</p>
      <p className="mt-2 text-[11px] leading-6 text-slate-500">بعد التحويل، أرسل مرجع العملية عبر إشعار واتساب ليتمتّع طلبك بالمراجعة والتفعيل.</p>
      {copied && <span className="sr-only" role="status" aria-live="polite">تم نسخ رقم الحساب {BANKAK_ACCOUNT}</span>}
    </div>
  </section>;
}
