import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { loadPersistentBanner } from './adManager';

const ORIGINAL_WIDTH = 468;
const ORIGINAL_HEIGHT = 60;

type PersistentBannerProps = {
  visible: boolean;
};

export default function PersistentBanner({ visible }: PersistentBannerProps) {
  const slotRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const slot = slotRef.current;
    if (!slot) return;

    const updateScale = () => {
      const width = slot.clientWidth;
      setScale(width > 0 ? Math.min(1, width / ORIGINAL_WIDTH) : 1);
    };
    updateScale();

    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(updateScale);
    observer?.observe(slot);
    window.addEventListener('resize', updateScale);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateScale);
    };
  }, []);

  useEffect(() => {
    const placement = slotRef.current;
    if (!visible || !placement) return;

    let cancelled = false;
    void loadPersistentBanner(placement).then(result => {
      if (!cancelled && result === 'failed') setFailed(true);
    });
    return () => { cancelled = true; };
  }, [visible]);

  if (failed) return null;

  return (
    <aside
      className="knoz-ad-banner-sticky"
      aria-label="إعلان"
      hidden={!visible}
    >
      <div
        ref={slotRef}
        className="knoz-ad-banner-slot"
        style={{ height: `${ORIGINAL_HEIGHT * scale}px` }}
      >
        <div
          className="knoz-ad-banner-creative"
          style={{ '--knoz-ad-scale': scale } as CSSProperties}
        />
      </div>
    </aside>
  );
}
