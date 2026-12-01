// src/components/home/HomeAgendaCard.tsx
// Carte compacte & translucide "À l'agenda BNE" du Hero — Sans photo pour laisser respirer le diaporama Hero en fond, avec compteur temps réel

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

  if (eventsLoading) {
    return (
      <div className="rounded-xl border border-gold/25 bg-[#0a0d11]/75 backdrop-blur-md p-4 shadow-xl mt-6 lg:mt-0 animate-pulse space-y-3">
        <div className="h-3.5 w-32 bg-gold/15 rounded" />
        <div className="h-5 w-3/4 bg-white/10 rounded" />
        <div className="h-8 w-full bg-gold/15 rounded-lg" />
      </div>
    );
  }

  if (eventsError) {
    return (
      <div className="rounded-xl border border-gold/25 bg-[#0a0d11]/80 backdrop-blur-md p-4 shadow-xl mt-6 lg:mt-0 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs text-slate-300">
          <AlertCircle className="w-4 h-4 text-gold shrink-0" />
          <span>Agenda momentanément indisponible</span>
        </div>
        <Link
          to="/evenements"
          className="px-3 py-1.5 rounded-lg bg-gold text-slate-950 font-bold text-[11px] uppercase tracking-wider shrink-0"
        >
          Agenda
        </Link>
      </div>
    );
  }

  if (!featured) {
    return (
      <div className="rounded-xl border border-gold/30 bg-[#0a0d11]/75 backdrop-blur-md p-4 shadow-xl mt-6 lg:mt-0 space-y-2.5">
        <div className="eyebrow flex items-center gap-1.5 text-gold text-[11px]">
          <Sparkles size={12} className="animate-pulse-soft" /> {t('home.agenda.eyebrow')}
        </div>
        <div className="font-display text-base text-white">Prochaines dates en préparation</div>
        <p className="text-[11px] text-slate-300/80 leading-relaxed">
          Nos prochaines rencontres d&apos;affaires et séjours BNE seront annoncés prochainement.
        </p>
        <div className="flex gap-2 pt-1">
          <Link
            to="/evenements"
            className="flex-1 py-2 rounded-lg bg-gold/15 border border-gold/35 text-gold-light text-[11px] font-bold uppercase tracking-wider text-center"
          >
            Voir les éditions
          </Link>
          <Link
            to="/contact"
            className="flex-1 py-2 rounded-lg bg-gradient-to-r from-amber-500 to-yellow-500 text-slate-950 text-[11px] font-extrabold uppercase tracking-wider text-center"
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
    weekday: 'short',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });

  const displayTitle = isEn && featured.title_en ? featured.title_en : featured.title;
  const shortDesc = stripHtml(isEn && featured.description_en ? featured.description_en : featured.description);
  const isSejour =
    String(featured.type || '').toLowerCase().includes('séjour') ||
    String(featured.type || '').toLowerCase() === 'sejour';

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
    <div className="mt-6 lg:mt-0 w-full max-w-md lg:ml-auto">
      <div className="group relative rounded-xl border border-gold/35 bg-[#0b0e13]/72 backdrop-blur-md shadow-[0_16px_40px_-12px_rgba(0,0,0,0.75)] overflow-hidden transition-all duration-300 hover:border-gold/55 hover:bg-[#0b0e13]/82">
        {/* Filet doré supérieur */}
        <div className="h-[2px] w-full bg-gradient-to-r from-transparent via-gold to-transparent opacity-80" />

        <div className="p-4 space-y-3">
          {/* Ligne 1 : Titre Agenda + Statut + Navigation si plusieurs */}
          <div className="flex items-center justify-between gap-2">
            <div className="eyebrow flex items-center gap-1.5 text-gold text-[11px] font-bold tracking-[0.18em]">
              <Sparkles size={11} className="animate-pulse-soft" /> {t('home.agenda.eyebrow')}
            </div>

            <div className="flex items-center gap-1.5">
              {isFull ? (
                <span className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase bg-red-500/15 text-red-400 border border-red-500/35">
                  Complet
                </span>
              ) : !isOpen ? (
                <span className="px-2 py-0.5 rounded-full text-[9px] font-bold uppercase bg-slate-700/60 text-slate-300 border border-slate-600">
                  Clôturé
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase bg-emerald-500/15 text-emerald-400 border border-emerald-500/35">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  Ouvert
                </span>
              )}

              {upcomingEvents.length > 1 && (
                <div className="flex items-center gap-0.5 ml-1">
                  <button
                    type="button"
                    onClick={() => setSelectedIndex((i) => (i - 1 + upcomingEvents.length) % upcomingEvents.length)}
                    className="p-0.5 rounded border border-white/15 hover:border-gold/50 text-slate-300 hover:text-gold transition-colors cursor-pointer"
                    aria-label="Événement précédent"
                  >
                    <ChevronLeft size={12} />
                  </button>
                  <span className="text-[10px] font-mono text-slate-400 px-1">
                    {safeIndex + 1}/{upcomingEvents.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setSelectedIndex((i) => (i + 1) % upcomingEvents.length)}
                    className="p-0.5 rounded border border-white/15 hover:border-gold/50 text-slate-300 hover:text-gold transition-colors cursor-pointer"
                    aria-label="Événement suivant"
                  >
                    <ChevronRight size={12} />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Ligne 2 : Pastille date compacte + infos essentielles (sans photo redondante) */}
          <div className="flex gap-3 items-start">
            <div className="shrink-0 w-12 h-12 rounded-lg bg-gold/10 border border-gold/30 flex flex-col items-center justify-center">
              <span className="text-lg font-display font-bold text-gold-light leading-none">{day}</span>
              <span className="text-[9px] uppercase tracking-wider text-slate-300 font-semibold mt-0.5">{month}</span>
            </div>

            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 mb-0.5">
                <span className="text-[9px] font-bold uppercase tracking-[0.15em] text-gold">
                  {isSejour ? 'Séjour BNE' : 'Événement'}
                </span>
                {featured.price && (
                  <span className="px-1.5 py-0.2 rounded bg-gold/20 text-gold-light text-[9px] font-bold">
                    {featured.price}
                  </span>
                )}
              </div>

              <h3 className="font-display text-base font-bold text-white leading-snug truncate group-hover:text-gold-light transition-colors">
                {displayTitle}
              </h3>

              <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-slate-300/85">
                <span className="inline-flex items-center gap-1 capitalize">
                  <Calendar size={11} className="text-gold" /> {fullDateStr}
                </span>
                <span className="inline-flex items-center gap-1 text-slate-400">
                  <Clock size={10} className="text-gold/80" /> {timeStr}
                </span>
              </div>

              {featured.location && (
                <div className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-400 truncate">
                  <MapPin size={11} className="text-gold/75 shrink-0" />
                  <span className="truncate">{featured.location}</span>
                </div>
              )}
            </div>
          </div>

          {shortDesc && (
            <p className="text-[11px] text-slate-300/75 leading-relaxed line-clamp-1">
              {shortDesc}
            </p>
          )}

          {/* Bandeau compteur temps réel compact */}
          <div className="rounded-lg bg-black/45 border border-white/10 px-3 py-2 space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="inline-flex items-center gap-1.5 text-white font-semibold">
                <Users size={12} className="text-gold" />
                {statsLoading && !liveStats ? '...' : attendeesCount}{' '}
                {attendeesCount > 1 ? 'inscrits' : 'inscrit'}
                {maxAttendees !== null && <span className="text-slate-400 font-normal">/ {maxAttendees}</span>}
              </span>

              {remainingSeats !== null && (
                <span
                  className={`text-[10px] font-bold ${
                    remainingSeats === 0
                      ? 'text-red-400'
                      : remainingSeats <= 10
                      ? 'text-amber-300'
                      : 'text-gold-light'
                  }`}
                >
                  {remainingSeats === 0
                    ? 'Plus aucune place'
                    : `${remainingSeats} place${remainingSeats > 1 ? 's' : ''} restante${remainingSeats > 1 ? 's' : ''}`}
                </span>
              )}
            </div>

            {fillPercent !== null && (
              <div className="h-1 w-full rounded-full bg-white/10 overflow-hidden">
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
            )}
            {statsError && (
              <div className="text-[9px] text-amber-400/80">Resynchronisation du compteur…</div>
            )}
          </div>

          {/* Boutons compacts : Découvrir + Réserver */}
          <div className="flex gap-2">
            <Link
              to={discoverUrl}
              className="flex-1 px-3 py-2 rounded-lg border border-gold/35 bg-white/[0.04] hover:bg-gold/15 text-gold-light text-[11px] font-bold uppercase tracking-[0.12em] flex items-center justify-center gap-1.5 transition-colors"
            >
              Découvrir <ArrowRight size={12} />
            </Link>

            {canReserve ? (
              isExternal ? (
                <a
                  href={reserveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 px-3 py-2 rounded-lg bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 text-[11px] font-extrabold uppercase tracking-[0.12em] flex items-center justify-center gap-1.5 shadow-md shadow-amber-500/20 transition-all"
                >
                  <Ticket size={12} /> Réserver
                </a>
              ) : (
                <Link
                  to={reserveUrl}
                  className="flex-1 px-3 py-2 rounded-lg bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 text-[11px] font-extrabold uppercase tracking-[0.12em] flex items-center justify-center gap-1.5 shadow-md shadow-amber-500/20 transition-all"
                >
                  <Ticket size={12} /> Réserver
                </Link>
              )
            ) : (
              <button
                type="button"
                disabled
                className="flex-1 px-3 py-2 rounded-lg bg-slate-800/80 border border-slate-700 text-slate-400 text-[11px] font-bold uppercase tracking-[0.12em] flex items-center justify-center gap-1.5 cursor-not-allowed"
              >
                <Lock size={11} /> {isFull ? 'Complet' : 'Fermé'}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
