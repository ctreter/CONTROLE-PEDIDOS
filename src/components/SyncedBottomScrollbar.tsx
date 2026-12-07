import React, { useCallback, useEffect, useRef, useState } from 'react';

interface SyncedBottomScrollbarProps {
  targetRef: React.RefObject<HTMLDivElement | null>;
  refreshKey?: string | number;
}

export function SyncedBottomScrollbar({
  targetRef,
  refreshKey,
}: SyncedBottomScrollbarProps) {
  const barRef = useRef<HTMLDivElement>(null);
  const syncingFromTable = useRef(false);
  const syncingFromBar = useRef(false);

  const [metrics, setMetrics] = useState<{
    visible: boolean;
    left: number;
    width: number;
    scrollWidth: number;
  }>({
    visible: false,
    left: 0,
    width: 0,
    scrollWidth: 0,
  });

  const measure = useCallback(() => {
    const el = targetRef.current;
    if (!el) {
      setMetrics((prev) => (prev.visible ? { ...prev, visible: false } : prev));
      return;
    }

    const rect = el.getBoundingClientRect();
    const hasHorizontalOverflow = el.scrollWidth > el.clientWidth + 2;

    setMetrics({
      visible: hasHorizontalOverflow && rect.width > 0,
      left: Math.round(rect.left),
      width: Math.round(rect.width),
      scrollWidth: el.scrollWidth,
    });

    if (barRef.current && !syncingFromBar.current) {
      barRef.current.scrollLeft = el.scrollLeft;
    }
  }, [targetRef]);

  useEffect(() => {
    const el = targetRef.current;
    if (!el) return;

    measure();

    const handleTableScroll = () => {
      if (syncingFromBar.current) return;
      if (!barRef.current) return;
      syncingFromTable.current = true;
      barRef.current.scrollLeft = el.scrollLeft;
      requestAnimationFrame(() => {
        syncingFromTable.current = false;
      });
    };

    el.addEventListener('scroll', handleTableScroll, { passive: true });
    window.addEventListener('resize', measure, { passive: true });

    const observer = new ResizeObserver(() => {
      measure();
    });
    observer.observe(el);
    if (el.firstElementChild) {
      observer.observe(el.firstElementChild);
    }

    return () => {
      el.removeEventListener('scroll', handleTableScroll);
      window.removeEventListener('resize', measure);
      observer.disconnect();
    };
  }, [targetRef, measure, refreshKey]);

  const handleBarScroll = () => {
    const el = targetRef.current;
    const bar = barRef.current;
    if (!el || !bar || syncingFromTable.current) return;

    syncingFromBar.current = true;
    el.scrollLeft = bar.scrollLeft;
    requestAnimationFrame(() => {
      syncingFromBar.current = false;
    });
  };

  if (!metrics.visible) return null;

  return (
    <div
      className="no-print fixed bottom-0 z-30 bg-white/95 backdrop-blur-sm border-t border-slate-300 shadow-[0_-2px_8px_rgba(15,23,42,0.08)]"
      style={{
        left: `${metrics.left}px`,
        width: `${metrics.width}px`,
      }}
      aria-label="Barra de rolagem horizontal da tabela"
    >
      <div
        ref={barRef}
        onScroll={handleBarScroll}
        className="overflow-x-auto overflow-y-hidden always-visible-x-scrollbar"
        style={{ height: '14px' }}
      >
        <div
          style={{
            width: `${metrics.scrollWidth}px`,
            height: '1px',
          }}
        />
      </div>
    </div>
  );
}
