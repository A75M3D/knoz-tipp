const BANNER_SCRIPT_ID = 'knoz-ad-bauval-97ea0ad109d0b815128693c9d34f21f3';
const BANNER_SCRIPT_SRC = 'https://bauval.org/14/97ea0ad109d0b815128693c9d34f21f3';

type BannerState = 'idle' | 'loading' | 'loaded' | 'failed';

let bannerState: BannerState = 'idle';
let bannerLoadPromise: Promise<BannerState> | null = null;

/**
 * Mounts the supplied Adsterra 468×60 banner code once per page load.
 * A successfully loaded script is deliberately not treated as proof of an impression
 * or of a completed view; this loader is only for the persistent display banner.
 */
export function loadPersistentBanner(target: HTMLElement): Promise<BannerState> {
  if (bannerLoadPromise) return bannerLoadPromise;

  const existing = document.getElementById(BANNER_SCRIPT_ID) as HTMLScriptElement | null;
  if (existing) {
    bannerState = existing.dataset.loadState === 'loaded' ? 'loaded' : 'loading';
    if (bannerState === 'loaded') return Promise.resolve(bannerState);
    return new Promise(resolve => {
      existing.addEventListener('load', () => resolve('loaded'), { once: true });
      existing.addEventListener('error', () => resolve('failed'), { once: true });
    });
  }

  bannerState = 'loading';
  bannerLoadPromise = new Promise<BannerState>(resolve => {
    const script = document.createElement('script');
    script.id = BANNER_SCRIPT_ID;
    script.src = BANNER_SCRIPT_SRC;
    script.async = true;
    script.dataset.cfasync = 'false';
    script.dataset.loadState = 'loading';
    script.onload = () => {
      bannerState = 'loaded';
      script.dataset.loadState = 'loaded';
      resolve(bannerState);
    };
    script.onerror = () => {
      bannerState = 'failed';
      script.dataset.loadState = 'failed';
      bannerLoadPromise = null;
      console.warn('[KNOZ_ADS] Adsterra banner script failed to load. Educational features remain available.');
      resolve(bannerState);
    };

    // Keep the vendor script inside its own placement container so its iframe is
    // associated with the banner slot rather than an unrelated part of the page.
    target.appendChild(script);
  });

  return bannerLoadPromise;
}

/** Loads one fresh copy of the supplied ad into an interstitial placement. */
export function loadInterstitialAd(target: HTMLElement): Promise<BannerState> {
  return new Promise<BannerState>(resolve => {
    const script = document.createElement('script');
    script.id = `knoz-ad-gate-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    script.src = BANNER_SCRIPT_SRC;
    script.async = true;
    script.dataset.cfasync = 'false';
    script.onload = () => resolve('loaded');
    script.onerror = () => {
      console.warn('[KNOZ_ADS] Interstitial ad script failed to load. The student can continue.');
      resolve('failed');
    };
    target.appendChild(script);
  });
}
