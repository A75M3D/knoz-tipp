import { useEffect, useRef, useState } from 'react';

const ADSTERRA_BANNER_KEY = '7ce5167fa9db18d48394cd64d673a21e';
const ADSTERRA_BANNER_SCRIPT = 'https://bauval.org/22/7ce5167fa9db18d48394cd64d673a21e';
const BANNER_WIDTH = 468;
const BANNER_HEIGHT = 60;
const SERVICE_GATE_TIMEOUT_MS = 10_000;

type BannerOptions = {
  key: string;
  format: 'iframe';
  height: number;
  width: number;
  params: Record<string, never>;
};

declare global {
  interface Window {
    atOptions?: BannerOptions;
  }
}

export type ServiceAdSlot = 'exam' | 'lecture';
export type ServiceAdProvider = (slot: ServiceAdSlot, signal: AbortSignal) => Promise<void>;

let bannerLoadPromise: Promise<void> | null = null;
let serviceAdProvider: ServiceAdProvider | null = null;

/**
 * The supplied 468x60 tag is a banner, not an interstitial and exposes no
 * documented view-completion event. Never use its load event as proof that an
 * exam/lecture ad was watched. A future provider may be registered only when
 * it uses an approved service-ad format and a trustworthy completion signal.
 */
export function setServiceAdProvider(provider: ServiceAdProvider | null) {
  serviceAdProvider = provider;
}

async function mountPersistentBanner(host: HTMLDivElement): Promise<void> {
  if (bannerLoadPromise) return bannerLoadPromise;

  bannerLoadPromise = new Promise<void>((resolve, reject) => {
    window.atOptions = {
      key: ADSTERRA_BANNER_KEY,
      format: 'iframe',
      height: BANNER_HEIGHT,
      width: BANNER_WIDTH,
      params: {},
    };

    const optionsScript = document.createElement('script');
    optionsScript.type = 'text/javascript';
    // Keep the publisher-provided Adsterra options and key unchanged.
    optionsScript.textContent = `atOptions = {
      'key' : '7ce5167fa9db18d48394cd64d673a21e',
      'format' : 'iframe',
      'height' : 60,
      'width' : 468,
      'params' : {}
    };`;

    const adScript = document.createElement('script');
    adScript.type = 'text/javascript';
    adScript.dataset.cfasync = 'false';
    adScript.src = ADSTERRA_BANNER_SCRIPT;
    adScript.onload = () => resolve();
    adScript.onerror = () => reject(new Error('تعذر تحميل إعلان Adsterra الثابت.'));

    host.append(optionsScript, adScript);
  });

  return bannerLoadPromise;
}

async function runServiceGate<T>(slot: ServiceAdSlot, continueAction: () => T | Promise<T>): Promise<T> {
  const provider = serviceAdProvider;
  if (provider) {
    const controller = new AbortController();
    let timeout: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        provider(slot, controller.signal),
        new Promise<void>(resolve => {
          timeout = setTimeout(() => {
            controller.abort();
            resolve();
          }, SERVICE_GATE_TIMEOUT_MS);
        }),
      ]);
    } catch (error) {
      // Ads are supplementary; network/provider errors must not lock learning.
      console.warn(`[KNOOZ_AD_GATE_${slot.toUpperCase()}]`, error);
    } finally {
      if (timeout !== undefined) clearTimeout(timeout);
    }
  }

  // No service-ad provider is currently registered. Continue rather than
  // disguising the ordinary banner as an interstitial or blocking the service.
  return continueAction();
}

export function ExamAdGate<T>(continueAction: () => T | Promise<T>): Promise<T> {
  return runServiceGate('exam', continueAction);
}

export function LectureAdGate<T>(continueAction: () => T | Promise<T>): Promise<T> {
  return runServiceGate('lecture', continueAction);
}

/** Shared banner manager. Kept mounted across client-side navigation. */
export function AdManager({ enabled }: { enabled: boolean }) {
  return <PersistentBanner enabled={enabled} />;
}

export function PersistentBanner({ enabled = true }: { enabled?: boolean }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const viewport = () => hostRef.current?.parentElement?.parentElement ?? null;
    const measure = () => {
      const availableWidth = viewport()?.clientWidth || BANNER_WIDTH;
      setScale(Math.min(1, availableWidth / BANNER_WIDTH));
    };
    measure();
    const observedViewport = viewport();
    const observer = typeof ResizeObserver !== 'undefined' && observedViewport
      ? new ResizeObserver(measure)
      : null;
    if (observer && observedViewport) observer.observe(observedViewport);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, []);

  useEffect(() => {
    const host = hostRef.current;
    if (!enabled || !host) return;
    let cancelled = false;
    void mountPersistentBanner(host).catch(error => {
      if (!cancelled) {
        console.warn('[KNOOZ_AD_BANNER]', error);
        setFailed(true);
      }
    });
    return () => { cancelled = true; };
  }, [enabled]);

  if (failed) return null;
  const width = BANNER_WIDTH * scale;
  const height = BANNER_HEIGHT * scale;

  return (
    <div
      className="sticky z-20 border-b border-[#e4eef0] bg-white/95 px-4 py-2 backdrop-blur-sm md:px-7"
      style={{ top: 78, display: enabled ? undefined : 'none' }}
      role="region"
      aria-label="مساحة إعلانية"
      data-ad-format="banner-468x60"
    >
      <div className="mx-auto flex max-w-6xl justify-center">
        <div className="relative overflow-hidden" style={{ width, height }}>
          <div
            ref={hostRef}
            className="absolute left-1/2 top-0"
            style={{ width: BANNER_WIDTH, height: BANNER_HEIGHT, transform: `translateX(-50%) scale(${scale})`, transformOrigin: 'top center' }}
          />
        </div>
      </div>
    </div>
  );
}
