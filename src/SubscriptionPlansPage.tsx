import { useState, type FormEvent } from 'react';
import { Check, ChevronLeft, Clock3, CreditCard, MessageCircle, ShieldCheck, Sparkles } from 'lucide-react';
import BankakTransferCard from './BankakTransferCard';
import { getSubscriptionPlan, SUBSCRIPTION_PLANS } from './lib/subscriptionPlans';
import type { SubscriptionInvoice, SubscriptionRequest } from './lib/subscription';

const SUPPORT_WHATSAPP = '249101470855';

type Props = {
  studentId: string;
  studentName: string;
  subscribed: boolean;
  invoice: SubscriptionInvoice | null;
  pendingRequest?: SubscriptionRequest;
  onRequest: (request: SubscriptionRequest) => void;
};

export default function SubscriptionPlansPage({ studentId, studentName, subscribed, invoice, pendingRequest, onRequest }: Props) {
  const [months, setMonths] = useState(1);
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [sent, setSent] = useState(false);
  const selectedPlan = getSubscriptionPlan(months);

  const submitPaymentNotice = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const request: SubscriptionRequest = {
      id: `REQ-${Date.now()}`,
      studentId,
      studentName,
      planMonths: months,
      paymentReference: reference.trim(),
      note: note.trim(),
      createdAt: new Date().toISOString(),
      status: 'pending',
    };
    onRequest(request);
    setSent(true);
    const message = encodeURIComponent([
      'السلام عليكم، أرسل إشعار تحويل لاشتراك كنوز طب.',
      `الخطة: ${selectedPlan.title} (${selectedPlan.duration})`,
      `المبلغ: ${selectedPlan.amountLabel}`,
      `اسم الطالب: ${studentName}`,
      `معرّف الطالب: ${studentId}`,
      `رقم مرجع العملية: ${reference.trim()}`,
      note.trim() ? `ملاحظة: ${note.trim()}` : '',
    ].filter(Boolean).join('\n'));
    window.location.assign(`https://api.whatsapp.com/send?phone=${SUPPORT_WHATSAPP}&text=${message}`);
  };

  return <section className="subscription-page pb-10 pt-8 sm:pt-10" dir="rtl">
    <div className="relative overflow-hidden rounded-[30px] border border-[#cde8e4] bg-gradient-to-br from-white via-[#f6fffd] to-[#fff8e7] p-5 shadow-soft sm:p-8">
      <div className="pointer-events-none absolute -left-12 -top-16 h-52 w-52 rounded-full bg-[#e5f6f2] blur-3xl" aria-hidden="true" />
      <div className="relative">
        <span className="inline-flex items-center gap-2 rounded-full border border-[#b7deda] bg-white/80 px-3 py-1.5 text-[11px] font-extrabold text-teal"><Sparkles size={14}/>عضوية كنوز طب</span>
        <h1 className="mt-4 font-display text-2xl leading-relaxed text-deep sm:text-3xl">اختر خطة الاشتراك المناسبة لك</h1>
        <p className="mt-2 max-w-2xl text-sm leading-7 text-slate-600">فعّل وصولك إلى محتوى كنوز طب التعليمي، واختر المدة التي تناسب خطتك الدراسية. جميع الرسوم موضحة بالجنيه السوداني.</p>
        {subscribed && invoice && <div className="mt-5 flex items-start gap-3 rounded-2xl border border-[#b7deda] bg-white/90 p-4 text-sm" role="status"><span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-mint text-teal"><ShieldCheck size={21}/></span><div><b className="text-deep">اشتراكك فعال حالياً</b><p className="mt-1 text-xs leading-6 text-slate-600">ينتهي في {new Date(invoice.endsAt).toLocaleDateString('ar')} — يمكنك تقديم طلب تجديد من هذه الصفحة.</p></div></div>}
      </div>
    </div>

    <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {SUBSCRIPTION_PLANS.map(plan => {
        const active = months === plan.months;
        return <button type="button" key={plan.months} aria-pressed={active} onClick={() => { setMonths(plan.months); setSent(false); }} className={`relative min-h-[166px] rounded-2xl border p-4 text-right transition-all ${active ? 'border-teal bg-gradient-to-br from-[#effbf8] to-white ring-2 ring-[#b7deda] shadow-[0_16px_32px_rgba(8,127,140,.12)]' : 'border-[#dcefee] bg-white hover:border-[#b7deda]'}`}>
          <span className={`inline-flex min-h-7 items-center rounded-full px-2.5 py-1 text-[10px] font-extrabold ${active ? 'bg-teal text-white' : 'bg-[#f1f7f6] text-slate-500'}`}>{plan.title}</span>
          {active && <Check size={17} className="absolute left-4 top-4 text-teal" aria-hidden="true"/>}
          <b className="mt-4 block font-display text-[25px] leading-tight text-deep">{plan.amountLabel}</b>
          <span className="mt-2 flex items-center gap-1.5 text-xs text-slate-500"><Clock3 size={13}/>{plan.duration}</span>
          <span className="mt-4 block text-[10px] font-bold text-teal">{active ? 'الخطة المحددة' : 'اختر هذه الخطة'}</span>
        </button>;
      })}
    </div>

    <div className="mt-6 grid items-start gap-4 lg:grid-cols-[.92fr_1.08fr]">
      <BankakTransferCard />
      <div className="rounded-2xl border border-[#dcefee] bg-white p-5 shadow-soft sm:p-6">
        <div className="flex items-center gap-2 text-teal"><CreditCard size={19}/><span className="text-xs font-extrabold">إرسال إشعار التحويل</span></div>
        {pendingRequest && <div className="mt-4 rounded-xl border border-[#f0d7a0] bg-[#fffaf0] p-3 text-xs leading-6 text-[#8b6519]" role="status">يوجد طلب اشتراك قيد المراجعة منذ {new Date(pendingRequest.createdAt).toLocaleDateString('ar')}. يمكنك متابعة المحادثة نفسها عبر واتساب إذا أرسلت إشعاراً سابقاً.</div>}
        {sent && <div className="mt-4 rounded-xl border border-[#b7deda] bg-[#f2fbf9] p-3 text-xs leading-6 text-deep" role="status">تم تسجيل طلبك محلياً. أكمل إرسال رسالة واتساب التي فُتحت لتصل تفاصيل مرجع العملية إلى فريق الدعم.</div>}
        <div className="mt-4 rounded-xl bg-[#f7fbfb] p-3 text-xs leading-6 text-slate-600"><b className="text-deep">الخطة المحددة:</b> {selectedPlan.title} · {selectedPlan.amountLabel} · {selectedPlan.duration}</div>
        <form onSubmit={submitPaymentNotice} className="mt-4 space-y-3">
          <label className="block text-xs font-bold text-deep">رقم مرجع التحويل <span className="text-[#c85f50]">*</span>
            <input value={reference} onChange={event => setReference(event.target.value)} required inputMode="numeric" autoComplete="off" dir="ltr" placeholder="أدخل رقم العملية بعد التحويل" className="mt-1.5 block w-full rounded-xl border border-[#dcefee] bg-white p-3 text-sm text-right" />
          </label>
          <label className="block text-xs font-bold text-deep">ملاحظة إضافية <span className="font-normal text-slate-400">(اختياري)</span>
            <textarea value={note} onChange={event => setNote(event.target.value)} rows={2} maxLength={240} placeholder="أي معلومات تساعد في مطابقة التحويل" className="mt-1.5 block w-full resize-y rounded-xl border border-[#dcefee] bg-white p-3 text-sm" />
          </label>
          <button type="submit" className="flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-l from-[#087f8c] to-[#075665] px-4 py-3 text-sm font-extrabold text-white shadow-[0_8px_18px_rgba(8,127,140,.18)] transition hover:-translate-y-0.5"><MessageCircle size={17}/>إرسال الإشعار عبر واتساب<ChevronLeft size={16}/></button>
        </form>
        <p className="mt-3 text-[10px] leading-6 text-slate-500">يتم تفعيل الاشتراك بعد مراجعة بيانات التحويل من فريق الدعم. لن يُطلب منك رقم سري أو رمز تحقق بنكك.</p>
      </div>
    </div>
  </section>;
}
