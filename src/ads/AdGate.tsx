import { useEffect, useRef, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { loadInterstitialAd } from './adManager';

type AdGateProps = {
  onContinue: () => void;
  onClose: () => void;
};

/** Shows the supplied ad before the student enters a course or starts exam generation. */
export default function AdGate({ onContinue, onClose }: AdGateProps) {
  const placementRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const placement = placementRef.current;
    if (!placement) return;

    let cancelled = false;
    const fallback = window.setTimeout(() => {
      if (!cancelled) setReady(true);
    }, 2500);

    void loadInterstitialAd(placement).then(() => {
      if (!cancelled) setReady(true);
    });

    return () => {
      cancelled = true;
      window.clearTimeout(fallback);
    };
  }, []);

  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-[#062f3dcc] p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label="إعلان قبل المتابعة">
      <div className="relative w-full max-w-lg rounded-3xl bg-white p-5 text-center shadow-2xl md:p-7">
        <button type="button" onClick={onClose} aria-label="إغلاق الإعلان" className="absolute left-3 top-3 grid h-8 w-8 place-items-center rounded-full bg-slate-100 text-slate-500">
          <X size={17} />
        </button>
        <span className="text-xs font-bold text-teal">إعلان</span>
        <h2 className="mt-2 font-display text-xl text-deep">شاهد الإعلان ثم تابع</h2>
        <div ref={placementRef} className="knoz-ad-gate-slot mt-5" />
        {!ready ? (
          <p className="mt-4 flex items-center justify-center gap-2 text-xs text-slate-500" role="status">
            <Loader2 size={15} className="animate-spin text-teal" /> جارٍ تحميل الإعلان...
          </p>
        ) : (
          <button type="button" onClick={onContinue} className="mt-5 rounded-xl bg-teal px-8 py-3 text-sm font-bold text-white shadow-sm">
            متابعة
          </button>
        )}
      </div>
    </div>
  );
}
