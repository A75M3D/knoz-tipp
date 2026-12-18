const BANNER_SCRIPT_ID = 'knoz-adsterra-banner-7ce5167fa9db18d48394cd64d673a21e';
const BANNER_SCRIPT_SRC = 'https://bauval.org/22/7ce5167fa9db18d48394cd64d673a21e';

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
    // This is the exact atOptions payload supplied for the persistent banner.
    (window as Window & { atOptions?: Record<string, unknown> }).atOptions = {
      key: '7ce5167fa9db18d48394cd64d673a21e',
      format: 'iframe',
      height: 60,
      width: 468,
      params: {},
    };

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
