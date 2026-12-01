// src/components/home/DynamicHeroBackground.tsx
// Diaporama dynamique CMS du Hero (images + vidéos lazy-loaded, transitions premium, prefers-reduced-motion, fallback résilient)

import React, { useState, useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import type { HeroMediaSlide, HeroTransitionType } from '@/types/organization';

interface DynamicHeroBackgroundProps {
  fallbackImage: string;
  previewSlides?: HeroMediaSlide[];
}

function getTransitionVariants(type: HeroTransitionType, reduced: boolean) {
  if (reduced) {
    return {
      initial: { opacity: 0 },
      animate: { opacity: 1 },
      exit: { opacity: 0 },
      transition: { duration: 0.4 },
    };
  }
  switch (type) {
    case 'zoom_in':
      return {
        initial: { opacity: 0, scale: 1.0 },
        animate: { opacity: 1, scale: 1.08 },
        exit: { opacity: 0, scale: 1.1 },
        transition: { opacity: { duration: 1.1 }, scale: { duration: 6.5, ease: 'easeOut' as const } },
      };
    case 'zoom_out':
      return {
        initial: { opacity: 0, scale: 1.12 },
        animate: { opacity: 1, scale: 1.0 },
        exit: { opacity: 0, scale: 0.98 },
        transition: { opacity: { duration: 1.1 }, scale: { duration: 6.5, ease: 'easeOut' as const } },
      };
    case 'slide_horizontal':
      return {
        initial: { opacity: 0, x: '4%' },
        animate: { opacity: 1, x: '0%' },
        exit: { opacity: 0, x: '-4%' },
        transition: { duration: 1.1, ease: [0.22, 1, 0.36, 1] as const },
      };
    case 'perspective':
      return {
        initial: { opacity: 0, scale: 1.06, rotateY: 4 },
        animate: { opacity: 1, scale: 1.0, rotateY: 0 },
        exit: { opacity: 0, scale: 0.97, rotateY: -3 },
        transition: { duration: 1.2, ease: [0.22, 1, 0.36, 1] as const },
      };
    case 'crossfade':
    default:
      return {
        initial: { opacity: 0 },
        animate: { opacity: 1 },
        exit: { opacity: 0 },
        transition: { duration: 1.2, ease: 'easeInOut' as const },
      };
  }
}

export function DynamicHeroBackground({ fallbackImage, previewSlides }: DynamicHeroBackgroundProps) {
  const prefersReducedMotion = Boolean(useReducedMotion());
  const [currentIndex, setCurrentIndex] = useState(0);
  const [failedUrls, setFailedUrls] = useState<Set<string>>(new Set());

  const { data: fetchedSlides = [] } = useQuery<HeroMediaSlide[]>({
    queryKey: ['hero-media-public'],
    queryFn: async () => {
      try {
        const res = await fetch('/api/hero_media.php?action=list_public');
        if (!res.ok) return [];
        const json = await res.json();
        return Array.isArray(json.data) ? json.data : [];
      } catch {
        return [];
      }
    },
    enabled: !previewSlides,
    staleTime: 30000,
    refetchInterval: 60000,
  });

  const activeSlides = useMemo(() => {
    const source = previewSlides ?? fetchedSlides;
    return source.filter(
      (s) => s.is_active && s.status !== 'draft' && s.media_url && !failedUrls.has(s.media_url)
    );
  }, [previewSlides, fetchedSlides, failedUrls]);

  // Réinitialiser l'index si la liste change
  useEffect(() => {
    if (currentIndex >= activeSlides.length) {
      setCurrentIndex(0);
    }
  }, [activeSlides.length, currentIndex]);

  // Minuterie respectant la durée propre de chaque média
  useEffect(() => {
    if (activeSlides.length <= 1) return;
    const current = activeSlides[currentIndex] || activeSlides[0];
    const duration = Math.max(2500, Number(current?.duration_ms || 6000));
    const timer = setTimeout(() => {
      setCurrentIndex((prev) => (prev + 1) % activeSlides.length);
    }, duration);
    return () => clearTimeout(timer);
  }, [activeSlides, currentIndex]);

  const markMediaFailed = (url: string) => {
    setFailedUrls((prev) => {
      const next = new Set(prev);
      next.add(url);
      return next;
    });
  };

  const currentSlide = activeSlides[currentIndex] || null;
  const variants = getTransitionVariants(currentSlide?.transition_type || 'crossfade', prefersReducedMotion);

  return (
    <div className="absolute inset-0 overflow-hidden bg-[#07090c]" style={{ perspective: '1200px' }}>
      <AnimatePresence mode="sync" initial={false}>
        {currentSlide ? (
          <motion.div
            key={`${currentSlide.id}-${currentSlide.media_url}`}
            initial={variants.initial}
            animate={variants.animate}
            exit={variants.exit}
            transition={variants.transition}
            className="absolute inset-0 w-full h-full will-change-transform"
          >
            {currentSlide.media_type === 'video' ? (
              <video
                key={currentSlide.media_url}
                src={currentSlide.media_url}
                poster={currentSlide.poster_url || fallbackImage}
                autoPlay
                muted
                loop={activeSlides.length === 1}
                playsInline
                preload="metadata"
                onError={() => markMediaFailed(currentSlide.media_url)}
                className="w-full h-full object-cover"
              />
            ) : (
              <img
                src={currentSlide.media_url}
                alt={currentSlide.alt_text || currentSlide.source_label || "Cercle privé d'affaires MDIV"}
                loading="eager"
                onError={() => markMediaFailed(currentSlide.media_url)}
                className="w-full h-full object-cover"
              />
            )}
          </motion.div>
        ) : (
          <motion.div
            key="fallback-hero"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.6 }}
            className="absolute inset-0 w-full h-full"
          >
            <img
              src={fallbackImage}
              alt="Cercle privé d'affaires MDIV Network"
              className="w-full h-full object-cover"
            />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Overlays éditoriaux MDIV garantissant une lisibilité parfaite du texte, boutons et carte Agenda */}
      <div className="absolute inset-0 pointer-events-none" style={{ background: 'var(--gradient-hero)' }} />
      <div className="absolute inset-0 bg-gradient-to-r w-full lg:w-3/4 from-background/95 via-background/60 to-transparent pointer-events-none" />
      <div className="absolute inset-0 bg-gradient-to-t from-background via-transparent to-black/35 pointer-events-none" />

      {/* Indicateurs discrets de slides (si > 1 média) + légende facultative */}
      {activeSlides.length > 1 && (
        <div className="absolute bottom-5 right-6 z-20 hidden sm:flex items-center gap-3">
          {currentSlide?.caption && (
            <span className="px-3 py-1 rounded-full bg-black/60 backdrop-blur-md border border-gold/25 text-[11px] text-slate-200 max-w-xs truncate">
              {currentSlide.caption}
            </span>
          )}
          <div className="flex items-center gap-1.5 bg-black/50 backdrop-blur-md px-2.5 py-1.5 rounded-full border border-white/10">
            {activeSlides.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setCurrentIndex(idx)}
                aria-label={`Afficher le média Hero ${idx + 1}`}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  idx === currentIndex ? 'w-6 bg-gold' : 'w-1.5 bg-white/35 hover:bg-white/60'
                }`}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
