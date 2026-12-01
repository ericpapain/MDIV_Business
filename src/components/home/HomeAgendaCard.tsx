// src/components/home/HomeAgendaCard.tsx
// Carte premium "À l'agenda BNE" du Hero — Noir & Or, Compteur d'inscrits réel temps réel, responsive

import React, { useState, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Sparkles,
  Calendar,
  Clock,
  MapPin,
  Users,
  ArrowRight,
  Ticket,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import { useLanguage } from '@/i18n/LanguageContext';

const MONTHS_FR = ['JANV', 'FÉVR', 'MARS', 'AVR', 'MAI', 'JUIN', 'JUIL', 'AOÛT', 'SEPT', 'OCT', 'NOV', 'DÉC'];
const MONTHS_EN = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

function stripHtml(html?: string): string {
  if (!html) return '';
  return html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function HomeAgendaCard() {
  const { t, language } = useLanguage();
  const isEn = language === 'en';
  const [selectedIndex, setSelectedIndex] = useState(0);

  // 1. Chargement des événements & séjours publiés à venir
  const {
    data: allEvents,
    isLoading: eventsLoading,
    isError: eventsError,
  } = useQuery({
    queryKey: ['home-agenda-events'],
    queryFn: async () => {
      const res = await fetch('/api-public.php?action=events');
      if (!res.ok) throw new Error('Erreur réseau');
      const json = await res.json();
      return json.data || { upcoming: [], past: [] };
    },
    refetchInterval: 30000,
  });

  // Filtrer strictement les événements/séjours à venir, publiés et non archivés
  const upcomingEvents = useMemo(() => {
    const now = Date.now();
    return (allEvents?.upcoming || [])
      .filter((e: any) => {
        const ts = new Date(e.date).getTime();
        const pub = e.publication_status || 'published';
        return !isNaN(ts) && ts >= now && e.status !== 'archived' && pub === 'published';
      })
      .sort((a: any, b: any) => new Date(a.date).getTime() - new Date(b.date).getTime())
      .slice(0, 5);
  }, [allEvents]);

  const safeIndex = selectedIndex < upcomingEvents.length ? selectedIndex : 0;
  const featured = upcomingEvents[safeIndex] || null;

  // 2. Compteur d'inscrits temps réel depuis le backend (zéro PII, rafraîchissement 15s)
  const {
    data: liveStats,
    isLoading: statsLoading,
    isError: statsError,
  } = useQuery({
    queryKey: ['home-agenda-live-stats', featured?.id],
    queryFn: async () => {
      const res = await fetch(`/api-public.php?action=event_stats&event_id=${featured.id}`);
      if (!res.ok) throw new Error('Erreur stats');
      const json = await res.json();
      return json.data;
    },
    enabled: Boolean(featured?.id),
    refetchInterval: 15000,
    staleTime: 5000,
  });

  // État chargement initial
  if (eventsLoading) {
    return (
      <div className="rounded-2xl border border-gold/25 bg-[#0a0d11]/90 backdrop-blur-xl p-6 shadow-2xl mt-8 lg:mt-0 animate-pulse space-y-4">
        <div className="h-4 w-36 bg-gold/15 rounded" />
        <div className="h-40 w-full bg-white/5 rounded-xl" />
        <div className="h-5 w-3/4 bg-white/10 rounded" />
        <div className="h-10 w-full bg-gold/15 rounded-xl" />
      </div>
    );
  }

  // État erreur réseau
  if (eventsError) {
    return (
      <div className="rounded-2xl border border-gold/25 bg-[#0a0d11]/90 backdrop-blur-xl p-6 shadow-2xl mt-8 lg:mt-0 text-center space-y-3">
        <AlertCircle className="w-7 h-7 text-gold mx-auto" />
        <h3 className="font-display text-lg text-white">Agenda BNE momentanément indisponible</h3>
        <p className="text-xs text-slate-400">Découvrez nos prochains rendez-vous directement sur la page Événements.</p>
        <Link
          to="/evenements"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gold text-slate-950 font-bold text-xs uppercase tracking-wider"
        >
          Voir l&apos;agenda complet <ArrowRight size={13} />
        </Link>
      </div>
    );
  }

  // État vide élégant (aucun événement à venir)
  if (!featured) {
    return (
      <div className="relative rounded-2xl border border-gold/30 bg-gradient-to-b from-[#11151b]/95 to-[#090b0f]/95 backdrop-blur-xl p-6 shadow-2xl mt-8 lg:mt-0 overflow-hidden">
        <div className="absolute -top-12 -right-12 w-36 h-36 rounded-full bg-gold/10 blur-2xl pointer-events-none" />
        <div className="eyebrow flex items-center gap-2 text-gold text-xs mb-3">
          <Sparkles size={13} className="animate-pulse-soft" /> {t('home.agenda.eyebrow')}
        </div>
        <h3 className="font-display text-xl text-white mb-2">Prochaines dates en préparation</h3>
        <p className="text-xs text-slate-300/80 leading-relaxed mb-5">
          Nos prochaines rencontres d&apos;affaires, sommets dirigeants et séjours immersifs BNE seront très prochainement annoncés.
        </p>
        <div className="flex flex-wrap gap-2.5">
          <Link
            to="/evenements"
            className="flex-1 px-4 py-2.5 rounded-xl bg-gold/15 border border-gold/35 text-gold-light hover:bg-gold/25 text-xs font-bold uppercase tracking-wider text-center transition-colors"
          >
            Voir les éditions
          </Link>
          <Link
            to="/contact"
            className="flex-1 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 text-slate-950 text-xs font-extrabold uppercase tracking-wider text-center"
          >
            Être informé
          </Link>
        </div>
      </div>
    );
  }

  const eventDate = new Date(featured.date);
  const day = eventDate.getDate();
  const month = isEn ? MONTHS_EN[eventDate.getMonth()] : MONTHS_FR[eventDate.getMonth()];
  const timeStr = eventDate.toLocaleTimeString(isEn ? 'en-US' : 'fr-FR', { hour: '2-digit', minute: '2-digit' });
  const fullDateStr = eventDate.toLocaleDateString(isEn ? 'en-US' : 'fr-FR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const displayTitle = isEn && featured.title_en ? featured.title_en : featured.title;
  const shortDesc = stripHtml(isEn && featured.description_en ? featured.description_en : featured.description);
  const isSejour =
    String(featured.type || '').toLowerCase().includes('séjour') ||
    String(featured.type || '').toLowerCase() === 'sejour';

  // Données réelles temps réel (fallback sur les valeurs initiales retournées par l'API events si stats en cours)
  const attendeesCount: number = liveStats?.attendees_count ?? Number(featured.attendees_count ?? 0);
  const maxAttendees: number | null =
    liveStats?.max_attendees !== undefined
      ? liveStats.max_attendees
      : featured.max_attendees != null && Number(featured.max_attendees) > 0
      ? Number(featured.max_attendees)
      : null;
  const remainingSeats: number | null =
    maxAttendees !== null ? Math.max(0, maxAttendees - attendeesCount) : null;
  const isFull = maxAttendees !== null && attendeesCount >= maxAttendees;
  const isOpen =
    liveStats?.is_registration_open !== undefined
      ? Boolean(liveStats.is_registration_open)
      : featured.is_registration_open !== 0 && featured.is_registration_open !== false;
  const canReserve = isOpen && !isFull;

  const fillPercent =
    maxAttendees !== null && maxAttendees > 0
      ? Math.min(100, Math.round((attendeesCount / maxAttendees) * 100))
      : null;

  const isExternal = Boolean(featured.billetterie_url && featured.billetterie_url.startsWith('http'));
  const discoverUrl = featured.id ? `/evenements/${featured.id}` : '/evenements';
  const reserveUrl = isExternal
    ? featured.billetterie_url
    : featured.id
    ? `/evenements/${featured.id}?reserve=1`
    : '/evenements';

  return (
    <div className="mt-8 lg:mt-0">
      <div className="group relative rounded-2xl border border-gold/35 bg-gradient-to-b from-[#11161d]/95 via-[#0b0e13]/95 to-[#080a0e]/98 backdrop-blur-xl shadow-[0_24px_60px_-15px_rgba(0,0,0,0.85),0_0_30px_rgba(212,175,55,0.12)] overflow-hidden transition-all duration-500 hover:border-gold/55">
        {/* Barre supérieure dorée subtile */}
        <div className="h-[2px] w-full bg-gradient-to-r from-transparent via-gold to-transparent opacity-80" />

        {/* En-tête de la carte */}
        <div className="px-5 pt-4 pb-3 flex items-center justify-between gap-2">
          <div className="eyebrow flex items-center gap-2 text-gold text-[12px] font-bold tracking-[0.2em]">
            <Sparkles size={13} className="animate-pulse-soft" /> {t('home.agenda.eyebrow')}
          </div>

          <div className="flex items-center gap-1.5">
            {isFull ? (
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-red-500/15 text-red-400 border border-red-500/35">
                Complet
              </span>
            ) : !isOpen ? (
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-slate-700/60 text-slate-300 border border-slate-600">
                Clôturé
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-500/15 text-emerald-400 border border-emerald-500/35">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Inscriptions ouvertes
              </span>
            )}
          </div>
        </div>

        {/* Visuel principal de l'événement / séjour */}
        <div className="relative mx-5 rounded-xl overflow-hidden border border-gold/20 aspect-[16/9] bg-[#07090c]">
          {featured.image_url ? (
            <img
              src={featured.image_url}
              alt={displayTitle}
              className="w-full h-full object-cover transition-transform duration-700 group-hover:scale-105"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-gold/20 via-slate-900 to-black flex items-center justify-center">
              <Calendar className="w-12 h-12 text-gold/40" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />

          {/* Badge Catégorie (Événement / Séjour) */}
          <div className="absolute top-3 left-3 flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-md text-[10px] font-extrabold uppercase tracking-[0.16em] bg-black/75 backdrop-blur-md text-gold-light border border-gold/40">
              {isSejour ? 'Séjour BNE' : 'Événement'}
            </span>
            {featured.price && (
              <span className="px-2.5 py-1 rounded-md text-[10px] font-bold bg-gold text-slate-950">
                {featured.price}
              </span>
            )}
          </div>

          {/* Pastille Date */}
          <div className="absolute top-3 right-3 w-12 h-12 rounded-lg bg-black/80 backdrop-blur-md border border-gold/40 flex flex-col items-center justify-center shadow-lg">
            <span className="text-lg font-display font-bold text-gold-light leading-none">{day}</span>
            <span className="text-[9px] uppercase tracking-wider text-slate-300 font-semibold mt-0.5">{month}</span>
          </div>

          {/* Compteur réel d'inscrits en bas de l'image */}
          <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 text-[11px]">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-black/75 backdrop-blur-md border border-white/10 text-white font-semibold">
              <Users size={12} className="text-gold" />
              <span>
                {statsLoading && !liveStats ? '...' : attendeesCount}{' '}
                {attendeesCount > 1 ? 'inscrits' : 'inscrit'}
              </span>
              {maxAttendees !== null && (
                <span className="text-slate-400 font-normal">/ {maxAttendees}</span>
              )}
            </div>

            {remainingSeats !== null && (
              <div
                className={`px-2.5 py-1 rounded-lg backdrop-blur-md border text-[10px] font-bold ${
                  remainingSeats === 0
                    ? 'bg-red-500/20 border-red-500/40 text-red-300'
                    : remainingSeats <= 10
                    ? 'bg-amber-500/20 border-amber-500/40 text-amber-300'
                    : 'bg-black/75 border-gold/30 text-gold-light'
                }`}
              >
                {remainingSeats === 0
                  ? 'Plus aucune place'
                  : `${remainingSeats} place${remainingSeats > 1 ? 's' : ''} restante${remainingSeats > 1 ? 's' : ''}`}
              </div>
            )}
          </div>
        </div>

        {/* Contenu détaillé */}
        <div className="p-5 space-y-3.5">
          <div>
            <h3 className="font-display text-xl font-bold text-white leading-snug line-clamp-2 group-hover:text-gold-light transition-colors">
              {displayTitle}
            </h3>

            <div className="mt-2 space-y-1 text-xs text-slate-300/90">
              <div className="flex items-center gap-2">
                <Calendar size={13} className="text-gold shrink-0" />
                <span className="capitalize">{fullDateStr}</span>
                <span className="text-slate-600">·</span>
                <Clock size={12} className="text-gold shrink-0" />
                <span>{timeStr}</span>
              </div>
              {featured.location && (
                <div className="flex items-start gap-2 text-slate-400">
                  <MapPin size={13} className="text-gold/80 shrink-0 mt-0.5" />
                  <span className="line-clamp-1">{featured.location}</span>
                </div>
              )}
            </div>
          </div>

          {shortDesc && (
            <p className="text-xs text-slate-400 leading-relaxed line-clamp-2">
              {shortDesc}
            </p>
          )}

          {/* Barre de remplissage réelle (uniquement si capacité définie) */}
          {fillPercent !== null && (
            <div className="space-y-1 pt-0.5">
              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span className="flex items-center gap-1">
                  <CheckCircle2 size={10} className="text-gold" /> Taux de remplissage réel
                </span>
                <span className="font-mono font-bold text-gold-light">{fillPercent}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-700 ${
                    isFull
                      ? 'bg-red-500'
                      : fillPercent >= 80
                      ? 'bg-gradient-to-r from-amber-500 to-orange-500'
                      : 'bg-gradient-to-r from-gold to-amber-300'
                  }`}
                  style={{ width: `${fillPercent}%` }}
                />
              </div>
            </div>
          )}

          {statsError && (
            <div className="text-[10px] text-amber-400/80">
              Compteur en cours de resynchronisation…
            </div>
          )}

          {/* Boutons d'action : Découvrir + Réserver */}
          <div className="pt-2 flex flex-col sm:flex-row gap-2.5">
            <Link
              to={discoverUrl}
              className="flex-1 px-4 py-2.5 rounded-xl border border-gold/35 bg-white/[0.03] hover:bg-gold/10 text-gold-light text-xs font-bold uppercase tracking-[0.14em] flex items-center justify-center gap-2 transition-colors"
            >
              Découvrir <ArrowRight size={13} />
            </Link>

            {canReserve ? (
              isExternal ? (
                <a
                  href={reserveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 text-xs font-extrabold uppercase tracking-[0.14em] flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 transition-all"
                >
                  <Ticket size={14} /> Réserver
                </a>
              ) : (
                <Link
                  to={reserveUrl}
                  className="flex-1 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 text-xs font-extrabold uppercase tracking-[0.14em] flex items-center justify-center gap-2 shadow-lg shadow-amber-500/20 transition-all"
                >
                  <Ticket size={14} /> Réserver
                </Link>
              )
            ) : (
              <button
                type="button"
                disabled
                className="flex-1 px-4 py-2.5 rounded-xl bg-slate-800/80 border border-slate-700 text-slate-400 text-xs font-bold uppercase tracking-[0.14em] flex items-center justify-center gap-2 cursor-not-allowed"
              >
                <Lock size={13} /> {isFull ? 'Complet' : 'Fermé'}
              </button>
            )}
          </div>

          {/* Sélecteur discret si plusieurs événements à venir */}
          {upcomingEvents.length > 1 && (
            <div className="pt-2 border-t border-white/10 flex items-center justify-between text-[11px] text-slate-400">
              <span>
                Événement {safeIndex + 1} / {upcomingEvents.length}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setSelectedIndex((i) => (i - 1 + upcomingEvents.length) % upcomingEvents.length)}
                  className="p-1 rounded-md border border-white/10 hover:border-gold/40 hover:text-gold transition-colors cursor-pointer"
                  aria-label="Événement précédent"
                >
                  <ChevronLeft size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedIndex((i) => (i + 1) % upcomingEvents.length)}
                  className="p-1 rounded-md border border-white/10 hover:border-gold/40 hover:text-gold transition-colors cursor-pointer"
                  aria-label="Événement suivant"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
