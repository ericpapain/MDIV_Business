// src/pages/EventHubPage.tsx
// Page publique événement (/evenements/:id) — Mise en page 2 colonnes premium avec formulaire d'inscription INTÉGRÉ (sans overlay flouté)

import { useState, useEffect, useRef } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Calendar,
  Clock,
  MapPin,
  Ticket,
  Gift,
  ArrowLeft,
  Share2,
  Loader2,
  Users,
  ShieldCheck,
  CheckCircle2,
  Lock,
  Sparkles,
  Info,
  ListChecks,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { PublicEventRegistrationModal } from '@/components/events/PublicEventRegistrationModal';
import { EventTombolaAnimation } from '@/components/events/EventTombolaAnimation';
import EventDescriptionExpandable from '@/components/events/EventDescriptionExpandable';
import { SimpleCountdown } from '@/components/event/SimpleCountdown';
import { toast } from 'sonner';
import { EventFeaturesConfig } from '@/types/eventEngine';
import { defaultEventFeatures } from '@/lib/eventFeatureCatalog';

export default function EventHubPage() {
  const { id } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const eventId = Number(id);

  const [isRegistrationExpanded, setIsRegistrationExpanded] = useState(
    () => searchParams.get('reserve') === '1'
  );
  const formSectionRef = useRef<HTMLDivElement | null>(null);

  // 1. Chargement direct de l'événement (respecte publication_status côté serveur)
  const { data: event, isLoading, isError } = useQuery({
    queryKey: ['public-event-details', eventId],
    queryFn: async () => {
      const res = await fetch(`/api/event_engine.php?action=get_event&id=${eventId}`);
      if (!res.ok) return null;
      const json = await res.json();
      return json.success ? json.data : null;
    },
    enabled: Boolean(eventId),
  });

  // 2. Compteur temps réel sans PII (rafraîchissement toutes les 15s)
  const { data: liveStats, refetch: refetchStats } = useQuery({
    queryKey: ['public-event-stats', eventId],
    queryFn: async () => {
      const res = await fetch(`/api-public.php?action=event_stats&event_id=${eventId}`);
      if (!res.ok) return null;
      const json = await res.json();
      return json.success ? json.data : null;
    },
    enabled: Boolean(event?.id),
    refetchInterval: 15000,
  });

  useEffect(() => {
    if (searchParams.get('reserve') === '1') {
      setIsRegistrationExpanded(true);
    }
  }, [searchParams]);

  const handleOpenRegistration = () => {
    setIsRegistrationExpanded(true);
    // Défilement fluide sur mobile / petits écrans vers le formulaire intégré
    setTimeout(() => {
      if (window.innerWidth < 1024 && formSectionRef.current) {
        formSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 80);
  };

  const featuresConfig: EventFeaturesConfig = event?.features_config
    ? typeof event.features_config === 'string'
      ? JSON.parse(event.features_config)
      : event.features_config
    : defaultEventFeatures;

  const programDays: any[] = (() => {
    if (!event?.program) return [];
    if (Array.isArray(event.program)) return event.program;
    if (typeof event.program === 'string') {
      try {
        const parsed = JSON.parse(event.program);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    return [];
  })();

  const handleShare = async () => {
    const shareData = {
      title: event?.title || 'Événement MDIV Network',
      text: event?.title,
      url: window.location.href,
    };
    if (navigator.share && navigator.canShare && navigator.canShare(shareData)) {
      try {
        await navigator.share(shareData);
        return;
      } catch (err: any) {
        if (err && err.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Lien de l'événement copié dans le presse-papier !");
    } catch {
      toast.error('Impossible de copier le lien.');
    }
  };

  if (isLoading) {
    return (
      <div className="min-h-screen pt-32 pb-20 flex items-center justify-center bg-[#07090c] text-white">
        <Loader2 className="w-8 h-8 animate-spin text-gold" />
      </div>
    );
  }

  if (isError || !event) {
    return (
      <div className="min-h-screen pt-32 pb-20 container max-w-3xl mx-auto px-4 text-center text-white space-y-4">
        <div className="w-14 h-14 rounded-full bg-gold/10 border border-gold/25 flex items-center justify-center mx-auto">
          <Lock className="text-gold w-6 h-6" />
        </div>
        <h2 className="font-display text-2xl font-bold">Événement introuvable ou non publié</h2>
        <p className="text-slate-400 text-sm">
          Cet événement n&apos;existe pas, est privé ou a été archivé.
        </p>
        <Link
          to="/evenements"
          className="inline-flex items-center gap-2 text-gold hover:text-gold-light mt-2 underline text-sm"
        >
          <ArrowLeft size={16} /> Retour aux événements
        </Link>
      </div>
    );
  }

  const hasRegistration = featuresConfig?.online_registration?.enabled !== false;
  const hasTombola = featuresConfig?.event_tombola?.enabled !== false;

  const attendeesCount: number = liveStats?.attendees_count ?? Number(event.attendees_count ?? 0);
  const maxAttendees: number | null =
    liveStats?.max_attendees !== undefined
      ? liveStats.max_attendees
      : event.max_attendees != null && Number(event.max_attendees) > 0
      ? Number(event.max_attendees)
      : null;
  const remainingSeats: number | null =
    maxAttendees !== null ? Math.max(0, maxAttendees - attendeesCount) : null;
  const isFull = maxAttendees !== null && attendeesCount >= maxAttendees;
  const isOpen =
    liveStats?.is_registration_open !== undefined
      ? Boolean(liveStats.is_registration_open)
      : event.is_registration_open !== 0 && event.is_registration_open !== false;
  const canReserve = hasRegistration && isOpen && !isFull;

  const eventDate = new Date(event.date);
  const formattedDate = eventDate.toLocaleDateString('fr-FR', {
    weekday: 'long',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const formattedTime = eventDate.toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="min-h-screen pt-24 sm:pt-28 pb-20 bg-[#07090c] text-white selection:bg-amber-500/30">
      {/* Fil d'Ariane */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mb-6 flex items-center justify-between gap-4">
        <Link
          to="/evenements"
          className="inline-flex items-center gap-2 text-xs uppercase tracking-wider text-slate-400 hover:text-gold transition-colors"
        >
          <ArrowLeft size={14} /> Retour à la liste des événements
        </Link>
        {isRegistrationExpanded && (
          <button
            type="button"
            onClick={() => setIsRegistrationExpanded(false)}
            className="text-xs text-gold hover:text-gold-light underline cursor-pointer"
          >
            Revenir à la vue détaillée
          </button>
        )}
      </div>

      {/* MISE EN PAGE 2 COLONNES (SANS OVERLAY FLOUTÉ) */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start transition-all duration-500">
          {/* COLONNE GAUCHE : Contexte complet de l'événement (se compacte sans jamais disparaître ni flouter) */}
          <div
            className={`${
              isRegistrationExpanded ? 'lg:col-span-5' : 'lg:col-span-7'
            } space-y-6 transition-all duration-500`}
          >
            <div className="rounded-3xl overflow-hidden bg-[#0c1015] border border-gold/20 shadow-2xl">
              {/* Image principale */}
              {event.image_url && (
                <div
                  className={`relative overflow-hidden border-b border-gold/15 transition-all duration-500 ${
                    isRegistrationExpanded ? 'aspect-[16/9]' : 'aspect-[16/10]'
                  }`}
                >
                  <img
                    src={event.image_url}
                    alt={event.title}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0c1015] via-transparent to-transparent" />
                  <div className="absolute top-4 left-4 flex flex-wrap items-center gap-2">
                    <span className="px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-black/75 backdrop-blur-md text-gold border border-gold/35">
                      {event.type || 'Événement'}
                    </span>
                    {event.price && (
                      <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-gold text-slate-950">
                        {event.price}
                      </span>
                    )}
                  </div>
                </div>
              )}

              <div className="p-6 sm:p-8 space-y-5">
                {!event.image_url && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="px-3 py-1 rounded-full text-[11px] font-bold uppercase tracking-wider bg-gold/10 text-gold border border-gold/30">
                      {event.type || 'Événement'}
                    </span>
                    {event.price && (
                      <span className="px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/25">
                        {event.price}
                      </span>
                    )}
                  </div>
                )}

                <h1
                  className={`font-display font-bold text-white leading-tight transition-all ${
                    isRegistrationExpanded ? 'text-2xl sm:text-3xl' : 'text-3xl sm:text-4xl'
                  }`}
                >
                  {event.title}
                </h1>

                {/* Date, heure et lieu */}
                <div className="flex flex-col sm:flex-row sm:flex-wrap gap-3 text-xs sm:text-sm text-slate-200 bg-white/[0.025] border border-white/10 rounded-2xl p-4">
                  <div className="flex items-center gap-2 font-medium">
                    <Calendar className="w-4 h-4 text-gold shrink-0" />
                    <span className="capitalize">{formattedDate}</span>
                  </div>
                  <div className="flex items-center gap-2 text-slate-300">
                    <Clock className="w-4 h-4 text-gold shrink-0" />
                    <span>{formattedTime}</span>
                  </div>
                  {event.location && (
                    <div className="flex items-start gap-2 text-slate-300 w-full">
                      <MapPin className="w-4 h-4 text-gold shrink-0 mt-0.5" />
                      <span>{event.location}</span>
                    </div>
                  )}
                </div>

                {/* Compte à rebours */}
                <div>
                  <SimpleCountdown targetDateStr={event.date} />
                </div>

                {/* Description */}
                {event.description && (
                  <div className="pt-1">
                    <EventDescriptionExpandable
                      description={event.description}
                      maxLines={isRegistrationExpanded ? 4 : 10}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Programme détaillé (si défini) */}
            {programDays.length > 0 && (
              <div className="rounded-2xl bg-[#0c1015] border border-slate-800 p-6 space-y-4">
                <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                  <ListChecks size={18} className="text-gold" /> Programme de l&apos;événement
                </h2>
                <div className="space-y-4">
                  {programDays.map((day, dIdx) => (
                    <div key={dIdx} className="space-y-2.5">
                      {day.day_label && (
                        <div className="text-xs font-bold uppercase tracking-wider text-gold">
                          {day.day_label}
                        </div>
                      )}
                      <div className="space-y-2 border-l border-gold/25 pl-4">
                        {(day.slots || []).map((slot: any, sIdx: number) => (
                          <div key={sIdx} className="py-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              {slot.time && (
                                <span className="text-[11px] font-mono text-gold-light bg-gold/10 px-2 py-0.5 rounded">
                                  {slot.time}
                                </span>
                              )}
                              <span className="text-sm font-semibold text-white">{slot.title}</span>
                            </div>
                            {slot.description && (
                              <p className="text-xs text-slate-400 mt-1">{slot.description}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Informations utiles */}
            <div className="rounded-2xl bg-[#0c1015] border border-slate-800/80 p-5 text-xs text-slate-300 space-y-2.5">
              <div className="font-semibold text-white flex items-center gap-2">
                <Info size={15} className="text-gold" /> Informations utiles
              </div>
              <ul className="space-y-1.5 text-slate-400">
                <li className="flex items-center gap-2">
                  <CheckCircle2 size={13} className="text-emerald-400 shrink-0" />
                  Badge numérique &amp; QR Code générés instantanément après validation.
                </li>
                <li className="flex items-center gap-2">
                  <ShieldCheck size={13} className="text-gold shrink-0" />
                  Vos coordonnées sont protégées et traitées conformément au RGPD.
                </li>
              </ul>
            </div>
          </div>

          {/* COLONNE DROITE : Carte d'inscription OU Formulaire complet intégré dans la page */}
          <div
            ref={formSectionRef}
            className={`${
              isRegistrationExpanded ? 'lg:col-span-7' : 'lg:col-span-5'
            } lg:sticky lg:top-24 transition-all duration-500`}
          >
            {!isRegistrationExpanded ? (
              <div className="rounded-3xl border border-gold/35 bg-gradient-to-b from-[#121720] to-[#0b0e13] p-6 sm:p-7 shadow-[0_24px_60px_-15px_rgba(0,0,0,0.85)] space-y-5">
                <div className="flex items-center justify-between gap-2">
                  <span className="eyebrow text-[11px] text-gold font-bold tracking-[0.2em] flex items-center gap-1.5">
                    <Sparkles size={13} /> Réservation officielle
                  </span>
                  {isFull ? (
                    <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase bg-red-500/15 text-red-400 border border-red-500/35">
                      Complet
                    </span>
                  ) : !isOpen ? (
                    <span className="px-2.5 py-1 rounded-full text-[10px] font-bold uppercase bg-slate-700/60 text-slate-300 border border-slate-600">
                      Inscriptions fermées
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold uppercase bg-emerald-500/15 text-emerald-400 border border-emerald-500/35">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                      Places disponibles
                    </span>
                  )}
                </div>

                <div>
                  <h2 className="font-display text-2xl font-bold text-white">Participer à cet événement</h2>
                  <p className="text-xs text-slate-400 mt-1">
                    Inscrivez-vous en quelques secondes et recevez immédiatement votre pass numérique.
                  </p>
                </div>

                {/* Compteur réel d'inscrits & places restantes */}
                <div className="rounded-2xl bg-black/40 border border-gold/20 p-4 space-y-3">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-400 flex items-center gap-1.5">
                      <Users size={14} className="text-gold" /> Participants inscrits
                    </span>
                    <span className="font-display text-base font-bold text-white">
                      {attendeesCount}
                      {maxAttendees !== null && <span className="text-slate-400 text-xs font-normal"> / {maxAttendees}</span>}
                    </span>
                  </div>

                  {remainingSeats !== null && (
                    <>
                      <div className="h-2 w-full rounded-full bg-white/10 overflow-hidden">
                        <div
                          className={`h-full rounded-full transition-all duration-700 ${
                            isFull ? 'bg-red-500' : 'bg-gradient-to-r from-gold to-amber-300'
                          }`}
                          style={{
                            width: `${Math.min(100, Math.round((attendeesCount / maxAttendees!) * 100))}%`,
                          }}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-400">Places restantes</span>
                        <span className={`font-bold ${remainingSeats === 0 ? 'text-red-400' : 'text-gold-light'}`}>
                          {remainingSeats === 0
                            ? 'Aucune place restante'
                            : `${remainingSeats} place${remainingSeats > 1 ? 's' : ''}`}
                        </span>
                      </div>
                    </>
                  )}

                  {event.price && (
                    <div className="pt-2 border-t border-white/10 flex items-center justify-between text-xs">
                      <span className="text-slate-400">Tarif / Accès</span>
                      <span className="font-bold text-gold-light">{event.price}</span>
                    </div>
                  )}
                </div>

                {/* CTA principal Réserver */}
                {hasRegistration && (
                  <Button
                    type="button"
                    disabled={!canReserve}
                    onClick={handleOpenRegistration}
                    className="w-full bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 disabled:opacity-50 disabled:cursor-not-allowed text-slate-950 font-extrabold py-4 h-auto rounded-xl shadow-lg shadow-amber-500/25 flex items-center justify-center gap-2 cursor-pointer transition-all text-sm tracking-wide"
                  >
                    {canReserve ? (
                      <>
                        <Ticket className="w-4 h-4 shrink-0" />
                        <span>Réserver ma place &amp; Obtenir mon Badge</span>
                      </>
                    ) : (
                      <>
                        <Lock className="w-4 h-4 shrink-0" />
                        <span>{isFull ? 'Événement complet' : 'Inscriptions fermées'}</span>
                      </>
                    )}
                  </Button>
                )}

                {/* Actions secondaires */}
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={handleShare}
                    className="flex-1 border-slate-700 bg-white/[0.03] hover:bg-white/[0.07] text-slate-200 hover:text-gold text-xs h-10 rounded-xl flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5 text-gold" /> Partager
                  </Button>

                  {hasTombola && (
                    <button
                      type="button"
                      onClick={() => {
                        const el = document.getElementById('tombola-section');
                        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }}
                      className="flex-1 px-4 h-10 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 bg-amber-500/15 text-amber-300 border border-amber-500/35 hover:bg-amber-500/25 transition-all cursor-pointer"
                    >
                      <Gift className="w-4 h-4 text-amber-400" /> Tombola Officielle
                    </button>
                  )}
                </div>
              </div>
            ) : (
              /* FORMULAIRE D'INSCRIPTION DIRECTEMENT INTÉGRÉ DANS LA COLONNE DROITE (ZÉRO FLOU) */
              <PublicEventRegistrationModal
                eventId={eventId}
                isOpen={true}
                embedded={true}
                onClose={() => setIsRegistrationExpanded(false)}
                onRegistered={() => refetchStats()}
              />
            )}
          </div>
        </div>

        {/* Section Tombola Officielle & Tirage au sort */}
        {hasTombola && (
          <div id="tombola-section" className="scroll-mt-24 mt-12">
            <EventTombolaAnimation eventId={eventId} />
          </div>
        )}
      </div>
    </div>
  );
}
