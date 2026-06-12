import { Children, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

type MobileAutoCarouselProps = {
  children: ReactNode;
  ariaLabel: string;
  intervalMs?: number;
  showDots?: boolean;
  className?: string;
  desktopTrackClassName?: string;
  slideClassName?: string;
};

const MOBILE_MEDIA_QUERY = '(max-width: 767px)';
const REDUCED_MOTION_MEDIA_QUERY = '(prefers-reduced-motion: reduce)';
const SWIPE_THRESHOLD_PX = 42;

function getMediaMatch(query: string) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }

  return window.matchMedia(query).matches;
}

function joinClasses(...values: Array<string | false | null | undefined>) {
  return values.filter(Boolean).join(' ');
}

export function MobileAutoCarousel({
  children,
  ariaLabel,
  intervalMs = 2000,
  showDots = true,
  className,
  desktopTrackClassName = 'md:grid md:grid-cols-2 md:gap-4',
  slideClassName,
}: MobileAutoCarouselProps) {
  const slides = useMemo(() => Children.toArray(children), [children]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isMobile, setIsMobile] = useState(() => getMediaMatch(MOBILE_MEDIA_QUERY));
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() => getMediaMatch(REDUCED_MOTION_MEDIA_QUERY));
  const [isVisible, setIsVisible] = useState(true);
  const [manualPause, setManualPause] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const touchStartXRef = useRef<number | null>(null);
  const touchCurrentXRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return undefined;
    }

    const mobileQuery = window.matchMedia(MOBILE_MEDIA_QUERY);
    const reducedMotionQuery = window.matchMedia(REDUCED_MOTION_MEDIA_QUERY);

    const handleMobileChange = (event: MediaQueryListEvent) => setIsMobile(event.matches);
    const handleReducedMotionChange = (event: MediaQueryListEvent) => setPrefersReducedMotion(event.matches);

    setIsMobile(mobileQuery.matches);
    setPrefersReducedMotion(reducedMotionQuery.matches);

    mobileQuery.addEventListener('change', handleMobileChange);
    reducedMotionQuery.addEventListener('change', handleReducedMotionChange);

    return () => {
      mobileQuery.removeEventListener('change', handleMobileChange);
      reducedMotionQuery.removeEventListener('change', handleReducedMotionChange);
    };
  }, []);

  useEffect(() => {
    if (!rootRef.current || typeof IntersectionObserver === 'undefined') {
      return undefined;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        setIsVisible(entry.isIntersecting);
      },
      { threshold: 0.35 },
    );

    observer.observe(rootRef.current);

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (slides.length <= 1 || !isMobile) {
      setCurrentIndex(0);
      return undefined;
    }

    setCurrentIndex((current) => (current >= slides.length ? 0 : current));
    return undefined;
  }, [isMobile, slides.length]);

  useEffect(() => {
    if (slides.length <= 1 || !isMobile || prefersReducedMotion || manualPause || !isVisible) {
      return undefined;
    }

    const timer = window.setInterval(() => {
      setCurrentIndex((current) => (current + 1) % slides.length);
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [intervalMs, isMobile, isVisible, manualPause, prefersReducedMotion, slides.length]);

  const goToIndex = (nextIndex: number, fromInteraction = false) => {
    setCurrentIndex((nextIndex + slides.length) % slides.length);
    if (fromInteraction) {
      setManualPause(true);
    }
  };

  const handleTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    touchStartXRef.current = event.touches[0]?.clientX ?? null;
    touchCurrentXRef.current = touchStartXRef.current;
  };

  const handleTouchMove = (event: React.TouchEvent<HTMLDivElement>) => {
    touchCurrentXRef.current = event.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = () => {
    const startX = touchStartXRef.current;
    const endX = touchCurrentXRef.current;

    touchStartXRef.current = null;
    touchCurrentXRef.current = null;

    if (startX === null || endX === null) {
      return;
    }

    const deltaX = endX - startX;
    if (Math.abs(deltaX) < SWIPE_THRESHOLD_PX) {
      return;
    }

    goToIndex(deltaX < 0 ? currentIndex + 1 : currentIndex - 1, true);
  };

  return (
    <div ref={rootRef} className={className} aria-label={ariaLabel}>
      <div className="overflow-hidden">
        <div
          className={joinClasses(
            'flex touch-pan-y transition-transform duration-500 ease-out md:transform-none',
            desktopTrackClassName,
            prefersReducedMotion && 'motion-reduce:transition-none',
          )}
          style={isMobile ? { transform: `translate3d(-${currentIndex * 100}%, 0, 0)` } : undefined}
          onTouchStart={isMobile ? handleTouchStart : undefined}
          onTouchMove={isMobile ? handleTouchMove : undefined}
          onTouchEnd={isMobile ? handleTouchEnd : undefined}
        >
          {slides.map((slide, index) => (
            <div key={`${ariaLabel}-slide-${index}`} className={joinClasses('w-full shrink-0 min-w-0 md:w-auto', slideClassName)}>
              {slide}
            </div>
          ))}
        </div>
      </div>

      {showDots && slides.length > 1 ? (
        <div className="mt-4 flex items-center justify-center gap-2 md:hidden">
          {slides.map((_, index) => (
            <button
              key={`${ariaLabel}-dot-${index}`}
              type="button"
              aria-label={`Ir a la vista ${index + 1} de ${slides.length}`}
              aria-pressed={currentIndex === index}
              onClick={() => goToIndex(index, true)}
              className={joinClasses(
                'h-2.5 rounded-full border border-gold/30 transition-all',
                currentIndex === index ? 'w-6 bg-gold' : 'w-2.5 bg-white/10',
              )}
            />
          ))}
        </div>
      ) : null}
    </div>
  );
}