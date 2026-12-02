// src/pages/business/BusinessDashboard.tsx
// Accueil de l'Espace Business : identité organisation, KPIs autorisés réels, événements à venir, dernières inscriptions & actions rapides

import React from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Building2,
  Calendar,
  Users,
  CheckCircle2,
  ArrowRight,
  Sparkles,
  Loader2,
  ExternalLink,
  Settings,
  Lock,
  Coffee,
  CalendarCheck,
} from 'lucide-react';
import { useBusinessAuth } from '@/contexts/BusinessAuthContext';

export default function BusinessDashboard() {
  const { user, organization, getAuthHeaders, hasGeneralPermission, hasEventModulePermission } = useBusinessAuth();

  const { data, isLoading } = useQuery({
    queryKey: ['business-dashboard', organization?.id],
    queryFn: async () => {
      const res = await fetch('/api/business.php?action=dashboard', {
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Erreur chargement tableau de bord');
      return json.data;
    },
    enabled: Boolean(organization?.id),
  });

  if (isLoading) {
    return (
      <div className="py-24 flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-gold" />
      </div>
    );
  }

  const stats = data?.stats || {};
  const upcomingEvents = data?.upcoming_events || [];
  const recentRegistrations = data?.recent_registrations || [];
  const recentCafeRequests = data?.recent_cafe_requests || [];
  const canViewEvents = hasGeneralPermission('events', 'view');
  const canCreateEvents = hasGeneralPermission('events', 'create');
  const canViewAttendees = hasEventModulePermission('attendees_crm', 'view');
  const canViewCafe = hasGeneralPermission('cafe_rencontre', 'view');
  const canViewCafeRequests = hasGeneralPermission('cafe_rencontre_requests', 'view');
  const hasAnyMainModule = canViewEvents || canViewCafe || canViewCafeRequests;

  return (
    <div className="space-y-7">
      {/* Bannière de bienvenue */}
      <div className="relative rounded-2xl border border-gold/25 bg-gradient-to-br from-[#12161c] via-[#0c1014] to-[#080a0d] p-6 sm:p-8 overflow-hidden shadow-xl">
        <div className="absolute -right-16 -top-16 w-64 h-64 rounded-full bg-gold/10 blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
          <div className="flex items-center gap-4">
            <div className="w-16 h-16 rounded-2xl border border-gold/40 bg-black flex items-center justify-center overflow-hidden shrink-0 shadow-lg">
              {organization?.logo_url ? (
                <img src={organization.logo_url} alt={organization.name} className="w-full h-full object-cover" />
              ) : (
                <Building2 size={28} className="text-gold" />
              )}
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-[0.22em] text-gold font-bold flex items-center gap-1.5">
                <Sparkles size={12} /> Bienvenue, {user?.first_name} {user?.last_name}
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-0.5">
                {organization?.name}
              </h1>
              <p className="text-xs text-slate-400 mt-1">
                {organization?.org_type} · {organization?.country} · Espace dédié &amp; isolé
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {canCreateEvents && (
              <Link
                to="/business/events?create=1"
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 text-slate-950 font-bold text-xs uppercase tracking-wider flex items-center gap-2 shadow-lg shadow-amber-500/20"
              >
                <Calendar size={14} /> Créer un événement
              </Link>
            )}
            {canViewCafe && (
              <Link
                to="/business/cafe-rencontre"
                className="px-4 py-2.5 rounded-xl border border-amber-500/40 bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 text-xs font-semibold flex items-center gap-2 transition-colors"
              >
                <Coffee size={14} /> Café Rencontre
              </Link>
            )}
            {canViewCafeRequests && (
              <Link
                to="/business/cafe-rencontre/demandes"
                className="px-4 py-2.5 rounded-xl border border-emerald-500/35 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 text-xs font-semibold flex items-center gap-2 transition-colors"
              >
                <CalendarCheck size={14} /> Demandes RDV Café
              </Link>
            )}
            <Link
              to="/business/organization"
              className="px-4 py-2.5 rounded-xl border border-gold/30 bg-white/[0.03] hover:bg-gold/10 text-gold-light text-xs font-semibold flex items-center gap-2 transition-colors"
            >
              <Settings size={14} /> Mon organisation
            </Link>
          </div>
        </div>
      </div>

      {/* Statistiques autorisées (uniquement données réelles) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {canViewEvents && (
          <>
            <div className="p-5 rounded-2xl border border-gold/20 bg-[#0d1116]">
              <div className="text-[11px] uppercase tracking-wider text-slate-400 flex items-center justify-between">
                <span>Événements totaux</span>
                <Calendar size={15} className="text-gold" />
              </div>
              <div className="text-3xl font-display font-bold gold-text mt-2">
                {stats.events_count ?? 0}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">Rattachés à votre organisation</div>
            </div>

            <div className="p-5 rounded-2xl border border-emerald-500/20 bg-[#0d1116]">
              <div className="text-[11px] uppercase tracking-wider text-slate-400 flex items-center justify-between">
                <span>Publiés en ligne</span>
                <CheckCircle2 size={15} className="text-emerald-400" />
              </div>
              <div className="text-3xl font-display font-bold text-emerald-400 mt-2">
                {stats.published_events_count ?? 0}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">Accessibles aux visiteurs</div>
            </div>

            <div className="p-5 rounded-2xl border border-gold/20 bg-[#0d1116]">
              <div className="text-[11px] uppercase tracking-wider text-slate-400 flex items-center justify-between">
                <span>À venir</span>
                <Sparkles size={15} className="text-gold" />
              </div>
              <div className="text-3xl font-display font-bold text-white mt-2">
                {stats.upcoming_events_count ?? 0}
              </div>
              <div className="text-[11px] text-slate-500 mt-1">Prochains rendez-vous</div>
            </div>
          </>
        )}

        {canViewAttendees && (
          <div className="p-5 rounded-2xl border border-gold/25 bg-gradient-to-br from-gold/10 to-[#0d1116]">
            <div className="text-[11px] uppercase tracking-wider text-gold-light flex items-center justify-between">
              <span>Total Inscrits</span>
              <Users size={15} className="text-gold" />
            </div>
            <div className="text-3xl font-display font-bold text-white mt-2">
              {stats.attendees_count ?? 0}
            </div>
            <div className="text-[11px] text-slate-400 mt-1">Inscriptions valides confirmées</div>
          </div>
        )}

        {canViewCafe && (
          <Link
            to="/business/cafe-rencontre"
            className="p-5 rounded-2xl border border-amber-500/25 bg-[#0d1116] hover:border-amber-400/50 transition-colors block"
          >
            <div className="text-[11px] uppercase tracking-wider text-amber-300/90 flex items-center justify-between">
              <span>Campagnes Café Rencontre</span>
              <Coffee size={15} className="text-amber-400" />
            </div>
            <div className="text-3xl font-display font-bold text-amber-300 mt-2">
              {stats.cafe_campaigns_count ?? 0}
            </div>
            <div className="text-[11px] text-slate-400 mt-1">
              {stats.cafe_active_campaigns_count ?? 0} active(s) · Gérer les QR Codes
            </div>
          </Link>
        )}

        {canViewCafeRequests && (
          <Link
            to="/business/cafe-rencontre/demandes"
            className="p-5 rounded-2xl border border-emerald-500/25 bg-[#0d1116] hover:border-emerald-400/50 transition-colors block"
          >
            <div className="text-[11px] uppercase tracking-wider text-emerald-300/90 flex items-center justify-between">
              <span>Demandes RDV Café</span>
              <CalendarCheck size={15} className="text-emerald-400" />
            </div>
            <div className="text-3xl font-display font-bold text-white mt-2">
              {stats.cafe_requests_count ?? 0}
            </div>
            <div className="text-[11px] text-emerald-400 mt-1">
              {stats.cafe_new_requests_count ?? 0} nouvelle(s) à traiter
            </div>
          </Link>
        )}

        {!hasAnyMainModule && (
          <div className="sm:col-span-4 p-5 rounded-2xl border border-slate-800 bg-[#0d1116] flex items-center gap-3 text-xs text-slate-400">
            <Lock size={18} className="text-gold shrink-0" />
            <span>
              Aucun module opérationnel n&apos;est encore activé pour votre organisation.
              Contactez MDIV Network pour ajuster vos accès.
            </span>
          </div>
        )}
      </div>

      {/* Deux colonnes : Événements à venir + Dernières inscriptions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {canViewEvents && (
          <div className={`${canViewAttendees ? 'lg:col-span-7' : 'lg:col-span-12'} rounded-2xl border border-slate-800/90 bg-[#0c1014] p-5 space-y-4`}>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
                <Calendar size={17} className="text-gold" /> Événements à venir
              </h2>
              <Link to="/business/events" className="text-xs text-gold hover:text-gold-light flex items-center gap-1">
                Tout gérer <ArrowRight size={13} />
              </Link>
            </div>

            {upcomingEvents.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-xl">
                Aucun événement à venir pour le moment.
              </div>
            ) : (
              <div className="space-y-3">
                {upcomingEvents.map((ev: any) => (
                  <div
                    key={ev.id}
                    className="p-3.5 rounded-xl border border-slate-800 bg-white/[0.02] hover:border-gold/30 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-white truncate">{ev.title}</div>
                      <div className="text-[11px] text-slate-400 mt-0.5">
                        {new Date(ev.date).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })} · {ev.location}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-gold/10 text-gold border border-gold/25">
                        {ev.attendees_count ?? 0}{ev.max_attendees ? ` / ${ev.max_attendees}` : ''} inscrit(s)
                      </span>
                      {ev.publication_status === 'published' && (
                        <Link
                          to={`/evenements/${ev.id}`}
                          target="_blank"
                          className="p-1.5 rounded-lg border border-slate-700 hover:border-gold text-slate-300 hover:text-gold"
                          title="Voir la page publique"
                        >
                          <ExternalLink size={13} />
                        </Link>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {canViewAttendees && (
          <div className="lg:col-span-5 rounded-2xl border border-slate-800/90 bg-[#0c1014] p-5 space-y-4">
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Users size={17} className="text-gold" /> Dernières inscriptions
            </h2>

            {recentRegistrations.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-xl">
                Aucune inscription enregistrée pour vos événements.
              </div>
            ) : (
              <div className="space-y-2.5">
                {recentRegistrations.map((reg: any) => (
                  <div key={reg.id} className="p-3 rounded-xl border border-slate-800/80 bg-white/[0.02] text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-white">
                        {reg.first_name} {reg.last_name}
                      </span>
                      <span className="text-[10px] text-emerald-400 font-semibold">Confirmé</span>
                    </div>
                    <div className="text-[11px] text-slate-400 truncate mt-0.5">
                      {reg.company ? `${reg.company} · ` : ''}{reg.event_title}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Dernières demandes RDV Café Rencontre (si autorisé) */}
      {canViewCafeRequests && (
        <div className="rounded-2xl border border-slate-800/90 bg-[#0c1014] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
              <Coffee size={17} className="text-amber-400" /> Dernières demandes RDV Café Rencontre
            </h2>
            <Link to="/business/cafe-rencontre/demandes" className="text-xs text-gold hover:text-gold-light flex items-center gap-1">
              Tout gérer <ArrowRight size={13} />
            </Link>
          </div>

          {recentCafeRequests.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400 border border-dashed border-slate-800 rounded-xl">
              Aucune demande de rendez-vous Café Rencontre enregistrée pour votre organisation.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {recentCafeRequests.map((req: any) => (
                <div key={req.id} className="p-3.5 rounded-xl border border-slate-800 bg-white/[0.02] text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white truncate">{req.requester_name}</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30 shrink-0">
                      {req.status}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {req.company_name}{req.city ? ` · ${req.city}` : ''}
                  </div>
                  <div className="text-[11px] text-gold/90 truncate">
                    {req.main_topic || req.campaign_title}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
