// src/pages/business/BusinessEvents.tsx
// Gestion des événements côté Espace Business — Strictement filtré par organisation & permissions réelles

import React, { useState, useEffect } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Calendar,
  Plus,
  Edit,
  Trash2,
  MapPin,
  Users,
  ExternalLink,
  Copy,
  Check,
  Loader2,
  Lock,
  Settings2,
  Layers,
  FileText,
  Megaphone,
  CalendarCheck,
  Gift,
  Radio,
  Share2,
  X,
  ShieldAlert,
} from 'lucide-react';
import { toast } from 'sonner';
import { useBusinessAuth } from '@/contexts/BusinessAuthContext';
import { EventFeaturesTab } from '@/components/admin/events/EventFeaturesTab';
import { CustomFieldsBuilder } from '@/components/admin/events/CustomFieldsBuilder';
import { EventAttendeesView } from '@/components/admin/events/EventAttendeesView';
import { EventPitchesAdminTab } from '@/components/admin/events/EventPitchesAdminTab';
import { EventMeetingsAdminTab } from '@/components/admin/events/EventMeetingsAdminTab';
import { EventTombolaAdminTab } from '@/components/admin/events/EventTombolaAdminTab';
import { EventRegieControlTab } from '@/components/admin/events/EventRegieControlTab';
import { defaultEventFeatures } from '@/lib/eventFeatureCatalog';
import type { EventModulePermissionKey } from '@/types/organization';

const PUB_BADGE: Record<string, { label: string; cls: string }> = {
  published: { label: 'Publié', cls: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30' },
  pending_review: { label: 'En attente MDIV', cls: 'bg-amber-500/15 text-amber-300 border-amber-500/30' },
  draft: { label: 'Brouillon', cls: 'bg-slate-700/60 text-slate-300 border-slate-600' },
  archived: { label: 'Archivé', cls: 'bg-red-500/15 text-red-400 border-red-500/30' },
};

export default function BusinessEvents() {
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const { organization, getAuthHeaders, hasGeneralPermission, hasEventModulePermission } = useBusinessAuth();

  const canView = hasGeneralPermission('events', 'view');
  const canCreate = hasGeneralPermission('events', 'create');
  const canEdit = hasGeneralPermission('events', 'edit');
  const canDelete = hasGeneralPermission('events', 'delete');

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingEvent, setEditingEvent] = useState<any | null>(null);
  const [form, setForm] = useState({
    title: '',
    date: '',
    location: '',
    description: '',
    price: '',
    image_url: '',
    max_attendees: '',
    is_registration_open: true,
    publication_status: 'draft' as 'draft' | 'pending_review',
  });

  const [selectedEvent, setSelectedEvent] = useState<any | null>(null);
  const [activeTab, setActiveTab] = useState<EventModulePermissionKey | null>(null);
  const [copiedId, setCopiedId] = useState<number | null>(null);

  useEffect(() => {
    if (searchParams.get('create') === '1' && canCreate) {
      openCreate();
      setSearchParams({}, { replace: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, canCreate]);

  const { data, isLoading } = useQuery({
    queryKey: ['business-events', organization?.id],
    queryFn: async () => {
      const res = await fetch('/api/business.php?action=events', {
        headers: getAuthHeaders(),
        credentials: 'include',
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Accès refusé');
      return json.data || { upcoming: [], past: [] };
    },
    enabled: canView && Boolean(organization?.id),
  });

  // Modules Event Engine strictement filtrés par permissions réelles
  const authorizedModules: {
    key: EventModulePermissionKey;
    label: string;
    icon: React.ComponentType<any>;
  }[] = [
    { key: 'catalog', label: 'Catalogue', icon: Layers },
    { key: 'custom_fields', label: 'Champs & Questions', icon: FileText },
    { key: 'attendees_crm', label: 'Inscrits & CRM', icon: Users },
    { key: 'pitches', label: 'Pitchs Entreprises', icon: Megaphone },
    { key: 'b2b_meetings', label: 'Rendez-vous B2B', icon: CalendarCheck },
    { key: 'tombola', label: 'Tombolas', icon: Gift },
    { key: 'live_regie', label: 'Régie LIVE (1080p)', icon: Radio },
    { key: 'distribution_links', label: 'Diffusion & Liens', icon: Share2 },
  ].filter((m) => hasEventModulePermission(m.key, 'view'));

  const openCreate = () => {
    setEditingEvent(null);
    setForm({
      title: '',
      date: '',
      location: '',
      description: '',
      price: '',
      image_url: '',
      max_attendees: '',
      is_registration_open: true,
      publication_status: 'draft',
    });
    setIsFormOpen(true);
  };

  const openEdit = (ev: any) => {
    setEditingEvent(ev);
    const d = ev.date ? new Date(ev.date) : null;
    const localIso = d && !isNaN(d.getTime())
      ? new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16)
      : '';
    setForm({
      title: ev.title || '',
      date: localIso,
      location: ev.location || '',
      description: ev.description || '',
      price: ev.price || '',
      image_url: ev.image_url || '',
      max_attendees: ev.max_attendees != null ? String(ev.max_attendees) : '',
      is_registration_open: ev.is_registration_open !== 0 && ev.is_registration_open !== false,
      publication_status: ev.publication_status === 'pending_review' ? 'pending_review' : 'draft',
    });
    setIsFormOpen(true);
  };

  const saveMutation = useMutation({
    mutationFn: async () => {
      const action = editingEvent ? 'update_event' : 'create_event';
      const payload = {
        ...(editingEvent ? { id: editingEvent.id } : {}),
        title: form.title.trim(),
        date: form.date,
        location: form.location.trim(),
        description: form.description,
        price: form.price.trim(),
        image_url: form.image_url.trim(),
        max_attendees: form.max_attendees ? Number(form.max_attendees) : null,
        is_registration_open: form.is_registration_open,
        publication_status: form.publication_status,
        type: 'Événement',
      };
      const res = await fetch(`/api/business.php?action=${action}`, {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Erreur enregistrement');
      return json;
    },
    onSuccess: () => {
      toast.success(editingEvent ? 'Événement mis à jour !' : 'Événement créé pour votre organisation !');
      queryClient.invalidateQueries({ queryKey: ['business-events'] });
      queryClient.invalidateQueries({ queryKey: ['business-dashboard'] });
      setIsFormOpen(false);
    },
    onError: (err: any) => toast.error(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch('/api/business.php?action=delete_event', {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify({ id }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Suppression refusée');
      return json;
    },
    onSuccess: () => {
      toast.success('Événement supprimé.');
      queryClient.invalidateQueries({ queryKey: ['business-events'] });
      queryClient.invalidateQueries({ queryKey: ['business-dashboard'] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  const saveFeaturesMutation = useMutation({
    mutationFn: async ({ eventId, featuresConfig }: { eventId: number; featuresConfig: any }) => {
      const res = await fetch('/api/event_engine.php?action=update_features', {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify({ event_id: eventId, features_config: featuresConfig }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Mise à jour refusée');
      return json.data;
    },
    onSuccess: (updated) => {
      toast.success('Modules mis à jour !');
      setSelectedEvent(updated);
      queryClient.invalidateQueries({ queryKey: ['business-events'] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  const copyPublicLink = (eventId: number) => {
    const url = `${window.location.origin}/evenements/${eventId}`;
    navigator.clipboard.writeText(url);
    setCopiedId(eventId);
    toast.success("Lien public d'inscription copié !");
    setTimeout(() => setCopiedId(null), 2000);
  };

  // Garde UI (en complément de la garde serveur 403)
  if (!canView) {
    return (
      <div className="py-20 text-center max-w-md mx-auto space-y-4">
        <div className="w-14 h-14 rounded-full bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mx-auto">
          <ShieldAlert className="text-amber-400 w-7 h-7" />
        </div>
        <h1 className="font-display text-xl font-bold text-white">Accès non autorisé</h1>
        <p className="text-xs text-slate-400">
          Votre organisation ne dispose pas de la permission <strong className="text-white">Événements</strong>.
          Contactez l&apos;administration MDIV pour activer ce module.
        </p>
      </div>
    );
  }

  const allEvents = [...(data?.upcoming || []), ...(data?.past || [])];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <div className="text-[11px] uppercase tracking-[0.2em] text-gold font-bold flex items-center gap-2 mb-1">
            <Calendar size={13} /> Espace Événements · {organization?.name}
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">Mes Événements</h1>
          <p className="text-xs text-slate-400 mt-1">
            Seuls les événements appartenant à votre organisation sont visibles et gérables ici.
          </p>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 text-slate-950 font-bold text-xs uppercase tracking-wider shadow-lg shadow-amber-500/20 cursor-pointer shrink-0"
          >
            <Plus size={15} /> Créer un événement
          </button>
        )}
      </div>

      {/* Liste des événements */}
      {isLoading ? (
        <div className="py-16 flex justify-center">
          <Loader2 className="w-7 h-7 animate-spin text-gold" />
        </div>
      ) : allEvents.length === 0 ? (
        <div className="py-16 text-center rounded-2xl border border-dashed border-slate-800 bg-[#0c1014] space-y-3">
          <Calendar className="w-10 h-10 text-slate-600 mx-auto" />
          <p className="text-sm font-semibold text-white">Aucun événement pour votre organisation</p>
          <p className="text-xs text-slate-400">
            {canCreate
              ? 'Créez votre premier événement pour démarrer la gestion des inscriptions.'
              : "La création d'événements n'est pas activée sur votre compte."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {allEvents.map((ev: any) => {
            const pub = PUB_BADGE[ev.publication_status || 'published'] || PUB_BADGE.published;
            const isPublished = (ev.publication_status || 'published') === 'published';
            return (
              <div
                key={ev.id}
                className="rounded-2xl border border-slate-800/90 bg-[#0c1014] overflow-hidden flex flex-col hover:border-gold/30 transition-all"
              >
                <div className="p-5 flex-1 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase border ${pub.cls}`}>
                      {pub.label}
                    </span>
                    <span className="text-[11px] font-semibold text-gold flex items-center gap-1">
                      <Users size={12} /> {ev.attendees_count ?? 0}
                      {ev.max_attendees ? ` / ${ev.max_attendees}` : ''} inscrit(s)
                    </span>
                  </div>

                  <h3 className="font-display text-lg font-bold text-white leading-snug">{ev.title}</h3>

                  <div className="text-xs text-slate-400 space-y-1">
                    <div className="flex items-center gap-1.5">
                      <Calendar size={12} className="text-gold/80" />
                      {new Date(ev.date).toLocaleDateString('fr-FR', {
                        weekday: 'short',
                        day: 'numeric',
                        month: 'long',
                        year: 'numeric',
                      })}
                    </div>
                    {ev.location && (
                      <div className="flex items-center gap-1.5">
                        <MapPin size={12} className="text-gold/80" /> {ev.location}
                      </div>
                    )}
                  </div>

                  {/* Lien public partageable (si publié) */}
                  {isPublished && (
                    <div className="pt-2 flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => copyPublicLink(ev.id)}
                        className="flex-1 px-3 py-1.5 rounded-lg bg-gold/10 border border-gold/25 text-gold text-[11px] font-semibold hover:bg-gold/15 flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        {copiedId === ev.id ? <Check size={12} /> : <Copy size={12} />}
                        Copier le lien public d&apos;inscription
                      </button>
                      <a
                        href={`/evenements/${ev.id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 rounded-lg border border-slate-700 hover:border-gold text-slate-300 hover:text-gold"
                        title="Ouvrir la page publique"
                      >
                        <ExternalLink size={13} />
                      </a>
                    </div>
                  )}
                </div>

                {/* Actions bas de carte selon permissions */}
                <div className="px-5 py-3 border-t border-slate-800/80 bg-white/[0.015] flex items-center justify-between gap-2">
                  {authorizedModules.length > 0 ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedEvent(ev);
                        setActiveTab(authorizedModules[0].key);
                      }}
                      className="px-3.5 py-1.5 rounded-lg bg-gold text-slate-950 font-bold text-xs flex items-center gap-1.5 hover:bg-gold-light cursor-pointer"
                    >
                      <Settings2 size={13} /> Gérer les modules ({authorizedModules.length})
                    </button>
                  ) : (
                    <span className="text-[11px] text-slate-500 flex items-center gap-1">
                      <Lock size={11} /> Consultation seule
                    </span>
                  )}

                  <div className="flex items-center gap-1.5">
                    {canEdit && (
                      <button
                        type="button"
                        onClick={() => openEdit(ev)}
                        className="p-1.5 rounded-lg border border-slate-700 hover:border-gold text-slate-300 hover:text-gold"
                        title="Modifier"
                      >
                        <Edit size={13} />
                      </button>
                    )}
                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Supprimer l'événement "${ev.title}" ?`)) {
                            deleteMutation.mutate(ev.id);
                          }
                        }}
                        className="p-1.5 rounded-lg border border-red-500/30 text-red-400 hover:bg-red-500/15"
                        title="Supprimer"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* MODALE CRÉATION / MODIFICATION ÉVÉNEMENT BUSINESS */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#0c1014] border border-gold/30 rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col shadow-2xl">
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-white">
                {editingEvent ? `Modifier : ${editingEvent.title}` : 'Créer un événement'}
              </h2>
              <button type="button" onClick={() => setIsFormOpen(false)} className="text-slate-400 hover:text-white">
                <X size={18} />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4 text-xs">
              <div className="p-3 rounded-xl bg-gold/5 border border-gold/20 text-slate-300">
                Propriétaire automatique : <strong className="text-gold">{organization?.name}</strong> (non modifiable).
                La publication sur le site public est validée par MDIV Network.
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-200 mb-1.5">Titre de l&apos;événement *</label>
                  <input
                    type="text"
                    value={form.title}
                    onChange={(e) => setForm({ ...form, title: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#07090b] border border-slate-700 outline-none text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-200 mb-1.5">Date &amp; heure *</label>
                  <input
                    type="datetime-local"
                    value={form.date}
                    onChange={(e) => setForm({ ...form, date: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#07090b] border border-slate-700 outline-none text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-200 mb-1.5">Lieu *</label>
                  <input
                    type="text"
                    value={form.location}
                    onChange={(e) => setForm({ ...form, location: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#07090b] border border-slate-700 outline-none text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-200 mb-1.5">Capacité maximale (optionnel)</label>
                  <input
                    type="number"
                    min={1}
                    value={form.max_attendees}
                    onChange={(e) => setForm({ ...form, max_attendees: e.target.value })}
                    placeholder="Illimité si vide"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#07090b] border border-slate-700 outline-none text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-200 mb-1.5">Tarif / Accès</label>
                  <input
                    type="text"
                    value={form.price}
                    onChange={(e) => setForm({ ...form, price: e.target.value })}
                    placeholder="Ex: Gratuit sur invitation, 90 € TTC"
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#07090b] border border-slate-700 outline-none text-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-200 mb-1.5">Image principale (URL)</label>
                  <input
                    type="text"
                    value={form.image_url}
                    onChange={(e) => setForm({ ...form, image_url: e.target.value })}
                    placeholder="/assets/..."
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#07090b] border border-slate-700 outline-none text-white"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-slate-200 mb-1.5">Description</label>
                  <textarea
                    rows={4}
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#07090b] border border-slate-700 outline-none text-white"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-slate-200 mb-1.5">Statut souhaité</label>
                  <select
                    value={form.publication_status}
                    onChange={(e) => setForm({ ...form, publication_status: e.target.value as any })}
                    className="w-full px-3.5 py-2.5 rounded-xl bg-[#07090b] border border-slate-700 outline-none text-white"
                  >
                    <option value="draft">Brouillon (privé)</option>
                    <option value="pending_review">Soumettre à validation MDIV</option>
                  </select>
                </div>
                <div className="flex items-end">
                  <label className="flex items-center gap-2 cursor-pointer pb-2">
                    <input
                      type="checkbox"
                      checked={form.is_registration_open}
                      onChange={(e) => setForm({ ...form, is_registration_open: e.target.checked })}
                      className="w-4 h-4 accent-amber-500"
                    />
                    <span className="text-slate-200 font-semibold">Inscriptions ouvertes</span>
                  </label>
                </div>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-slate-800 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setIsFormOpen(false)}
                className="px-4 py-2 rounded-xl border border-slate-700 text-xs font-semibold text-slate-300"
              >
                Annuler
              </button>
              <button
                type="button"
                disabled={saveMutation.isPending || !form.title.trim() || !form.date}
                onClick={() => saveMutation.mutate()}
                className="px-5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 text-slate-950 font-bold text-xs uppercase cursor-pointer"
              >
                {saveMutation.isPending ? 'Enregistrement...' : 'Enregistrer'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PANNEAU MODULES EVENT ENGINE (STRICTEMENT FILTRÉ PAR PERMISSIONS) */}
      {selectedEvent && activeTab && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
          <div className="bg-[#0c1014] border border-gold/30 rounded-2xl max-w-6xl w-full max-h-[92vh] overflow-hidden flex flex-col shadow-2xl">
            <div className="px-6 py-4 border-b border-slate-800 flex items-center justify-between">
              <div>
                <div className="text-[10px] uppercase tracking-[0.2em] text-gold font-bold">
                  MDIV Event Engine · {organization?.name}
                </div>
                <h2 className="font-display text-lg font-bold text-white">{selectedEvent.title}</h2>
              </div>
              <button type="button" onClick={() => setSelectedEvent(null)} className="p-2 text-slate-400 hover:text-white">
                <X size={18} />
              </button>
            </div>

            {/* Onglets dynamiques : UNIQUEMENT les modules autorisés */}
            <div className="flex border-b border-slate-800 px-4 overflow-x-auto bg-black/30">
              {authorizedModules.map((mod) => (
                <button
                  key={mod.key}
                  type="button"
                  onClick={() => setActiveTab(mod.key)}
                  className={`flex items-center gap-2 px-4 py-3 text-xs font-semibold border-b-2 whitespace-nowrap transition-colors cursor-pointer ${
                    activeTab === mod.key
                      ? 'border-gold text-gold'
                      : 'border-transparent text-slate-400 hover:text-white'
                  }`}
                >
                  <mod.icon size={14} /> {mod.label}
                </button>
              ))}
            </div>

            <div className="p-6 overflow-y-auto flex-1">
              {activeTab === 'catalog' && (
                <div className="space-y-4">
                  <EventFeaturesTab
                    config={selectedEvent.features_config || defaultEventFeatures}
                    onChange={(nextCfg) => {
                      if (!hasEventModulePermission('catalog', 'edit')) {
                        toast.error("Vous disposez d'un accès en consultation uniquement sur le Catalogue.");
                        return;
                      }
                      saveFeaturesMutation.mutate({ eventId: selectedEvent.id, featuresConfig: nextCfg });
                    }}
                  />
                </div>
              )}

              {activeTab === 'custom_fields' && <CustomFieldsBuilder eventId={selectedEvent.id} />}
              {activeTab === 'attendees_crm' && <EventAttendeesView eventId={selectedEvent.id} />}
              {activeTab === 'pitches' && <EventPitchesAdminTab eventId={selectedEvent.id} />}
              {activeTab === 'b2b_meetings' && <EventMeetingsAdminTab eventId={selectedEvent.id} />}
              {activeTab === 'tombola' && <EventTombolaAdminTab eventId={selectedEvent.id} />}
              {activeTab === 'live_regie' && <EventRegieControlTab eventId={selectedEvent.id} />}

              {activeTab === 'distribution_links' && (
                <div className="max-w-2xl space-y-4 text-xs">
                  <div className="p-5 rounded-xl border border-gold/25 bg-gold/5 space-y-3">
                    <h3 className="font-display text-base font-bold text-white">Lien public d&apos;inscription</h3>
                    <p className="text-slate-400">
                      Partagez ce lien avec vos participants. Il fonctionne sans connexion au CRM et n&apos;expose aucune donnée interne de votre organisation.
                    </p>
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        readOnly
                        value={`${window.location.origin}/evenements/${selectedEvent.id}`}
                        className="flex-1 px-3 py-2 rounded-lg bg-[#07090b] border border-slate-700 font-mono text-gold-light"
                      />
                      <button
                        type="button"
                        onClick={() => copyPublicLink(selectedEvent.id)}
                        className="px-4 py-2 rounded-lg bg-gold text-slate-950 font-bold"
                      >
                        Copier
                      </button>
                    </div>
                    {(selectedEvent.publication_status || 'published') !== 'published' && (
                      <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300">
                        Attention : cet événement est actuellement au statut <strong>{selectedEvent.publication_status}</strong>. Il deviendra accessible publiquement dès sa validation par MDIV Network.
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
