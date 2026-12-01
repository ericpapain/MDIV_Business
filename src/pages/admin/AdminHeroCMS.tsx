// src/pages/admin/AdminHeroCMS.tsx
// Rubrique Admin MDIV : Gestion centralisée du Diaporama Hero dynamique connecté aux galeries existantes

import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Film,
  Image as ImageIcon,
  Video,
  ArrowUp,
  ArrowDown,
  Trash2,
  Eye,
  EyeOff,
  Check,
  Sparkles,
  Loader2,
  Save,
  Plus,
  Layers,
} from 'lucide-react';
import { toast } from 'sonner';
import { DynamicHeroBackground } from '@/components/home/DynamicHeroBackground';
import { images } from '@/data/mockData';
import type { HeroMediaSlide, HeroTransitionType } from '@/types/organization';

const TRANSITIONS: { value: HeroTransitionType; label: string }[] = [
  { value: 'crossfade', label: 'Fondu croisé (élégant)' },
  { value: 'zoom_in', label: 'Zoom progressif (Ken Burns)' },
  { value: 'zoom_out', label: 'Dézoom cinématique' },
  { value: 'slide_horizontal', label: 'Translation horizontale' },
  { value: 'perspective', label: 'Légère perspective 3D' },
];

function getAdminHeaders(): HeadersInit {
  const token = localStorage.getItem('mdiv_admin_token') || localStorage.getItem('mdiv_token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export default function AdminHeroCMS() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<'selected' | 'galleries' | 'preview'>('selected');
  const [customUrl, setCustomUrl] = useState('');
  const [customType, setCustomType] = useState<'image' | 'video'>('image');
  const [customCaption, setCustomCaption] = useState('');

  // 1. Liste des médias sélectionnés pour le Hero
  const { data: slides = [], isLoading: slidesLoading } = useQuery<HeroMediaSlide[]>({
    queryKey: ['admin-hero-slides'],
    queryFn: async () => {
      const res = await fetch('/api/hero_media.php?action=list_admin', {
        headers: getAdminHeaders(),
        credentials: 'include',
      });
      const json = await res.json();
      return json.data || [];
    },
  });

  // 2. Tous les médias issus des galeries existantes (événements, séjours, replays)
  const { data: gallerySources = [], isLoading: galleriesLoading } = useQuery<any[]>({
    queryKey: ['admin-hero-gallery-sources'],
    queryFn: async () => {
      const res = await fetch('/api/hero_media.php?action=list_gallery_sources', {
        headers: getAdminHeaders(),
        credentials: 'include',
      });
      const json = await res.json();
      return json.data || [];
    },
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['admin-hero-slides'] });
    queryClient.invalidateQueries({ queryKey: ['admin-hero-gallery-sources'] });
    queryClient.invalidateQueries({ queryKey: ['hero-media-public'] });
  };

  const toggleGalleryMediaMutation = useMutation({
    mutationFn: async (candidate: any) => {
      const res = await fetch('/api/hero_media.php?action=toggle_gallery_media', {
        method: 'POST',
        headers: getAdminHeaders(),
        credentials: 'include',
        body: JSON.stringify({
          media_url: candidate.media_url,
          media_type: candidate.media_type,
          event_id: candidate.event_id,
          source_type: candidate.source_type,
          source_label: candidate.source_label,
          poster_url: candidate.poster_url,
          alt_text: candidate.source_label,
          is_active: !candidate.is_in_hero,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Erreur sauvegarde');
      return json;
    },
    onSuccess: (_d, candidate) => {
      toast.success(
        candidate.is_in_hero
          ? 'Média désactivé du Hero (fichier conservé dans la galerie).'
          : 'Média ajouté au diaporama Hero de la page d’accueil !'
      );
      invalidateAll();
    },
    onError: (err: any) => toast.error(err.message),
  });

  const updateSlideMutation = useMutation({
    mutationFn: async (slide: Partial<HeroMediaSlide> & { media_url: string }) => {
      const res = await fetch('/api/hero_media.php?action=save_slide', {
        method: 'POST',
        headers: getAdminHeaders(),
        credentials: 'include',
        body: JSON.stringify(slide),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Erreur mise à jour');
      return json.data;
    },
    onSuccess: () => {
      toast.success('Paramètres du média Hero enregistrés.');
      invalidateAll();
    },
    onError: (err: any) => toast.error(err.message),
  });

  const reorderMutation = useMutation({
    mutationFn: async (orderedIds: number[]) => {
      const res = await fetch('/api/hero_media.php?action=reorder_slides', {
        method: 'POST',
        headers: getAdminHeaders(),
        credentials: 'include',
        body: JSON.stringify({ ordered_ids: orderedIds }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Erreur réorganisation');
      return json.data;
    },
    onSuccess: () => {
      toast.success('Ordre du diaporama mis à jour.');
      invalidateAll();
    },
    onError: (err: any) => toast.error(err.message),
  });

  const deleteSlideMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await fetch('/api/hero_media.php?action=delete_slide', {
        method: 'POST',
        headers: getAdminHeaders(),
        credentials: 'include',
        body: JSON.stringify({ id }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Erreur suppression');
      return json;
    },
    onSuccess: () => {
      toast.success('Média retiré du Hero (le fichier original reste intact dans sa galerie).');
      invalidateAll();
    },
    onError: (err: any) => toast.error(err.message),
  });

  const moveSlide = (index: number, direction: -1 | 1) => {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= slides.length) return;
    const copy = [...slides];
    const [moved] = copy.splice(index, 1);
    copy.splice(targetIdx, 0, moved);
    reorderMutation.mutate(copy.map((s) => s.id));
  };

  const handleAddCustom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customUrl.trim()) return;
    updateSlideMutation.mutate({
      media_url: customUrl.trim(),
      media_type: customType,
      source_type: 'custom',
      source_label: 'Média ajouté manuellement',
      caption: customCaption.trim() || null,
      alt_text: customCaption.trim() || 'Média Hero MDIV',
      is_active: true,
      status: 'published',
      duration_ms: 6000,
      transition_type: 'crossfade',
    });
    setCustomUrl('');
    setCustomCaption('');
  };

  const activeCount = slides.filter((s) => s.is_active && s.status === 'published').length;

  return (
    <div className="space-y-6 pb-12">
      {/* En-tête */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/60 pb-5">
        <div>
          <div className="text-[11px] uppercase tracking-[0.22em] text-gold font-semibold flex items-center gap-2 mb-1">
            <Film size={13} /> CMS Bannière d&apos;Accueil · MDIV Admin
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-foreground">
            Gestion du Hero &amp; Diaporama Dynamique
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Sélectionnez les photographies et vidéos issues des galeries existantes d&apos;événements et séjours, définissez leur ordre, durée et transition.
          </p>
        </div>

        <div className="px-3.5 py-2 rounded-xl border border-gold/30 bg-gold/10 text-xs font-semibold text-gold shrink-0">
          {activeCount} média{activeCount > 1 ? 's' : ''} actif{activeCount > 1 ? 's' : ''} dans le Hero
        </div>
      </div>

      {/* Navigation par onglets */}
      <div className="flex flex-wrap gap-2 border-b border-border/60 pb-3">
        {[
          { id: 'selected', label: `Médias sélectionnés (${slides.length})`, icon: Layers },
          { id: 'galleries', label: `Galeries Événements & Séjours (${gallerySources.length})`, icon: ImageIcon },
          { id: 'preview', label: 'Prévisualiser le diaporama', icon: Sparkles },
        ].map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setActiveTab(t.id as any)}
            className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 transition-all cursor-pointer ${
              activeTab === t.id
                ? 'bg-gold text-slate-950 font-bold shadow'
                : 'bg-muted/30 text-muted-foreground hover:text-foreground border border-border/60'
            }`}
          >
            <t.icon size={14} /> {t.label}
          </button>
        ))}
      </div>

      {/* ONGLET 1 : MÉDIAS SÉLECTIONNÉS DANS LE HERO */}
      {activeTab === 'selected' && (
        <div className="space-y-6">
          {slidesLoading ? (
            <div className="py-12 flex justify-center">
              <Loader2 className="animate-spin text-gold" />
            </div>
          ) : slides.length === 0 ? (
            <div className="p-10 text-center rounded-2xl border border-dashed border-border bg-card/30 space-y-3">
              <Film className="w-10 h-10 text-muted-foreground/40 mx-auto" />
              <p className="text-sm font-semibold text-foreground">Aucun média sélectionné pour le moment</p>
              <p className="text-xs text-muted-foreground">
                L&apos;image par défaut MDIV reste affichée. Ouvrez l&apos;onglet « Galeries Événements &amp; Séjours » pour cocher des photos ou vidéos.
              </p>
              <button
                type="button"
                onClick={() => setActiveTab('galleries')}
                className="px-4 py-2 rounded-lg bg-gold text-slate-950 font-bold text-xs cursor-pointer"
              >
                Parcourir les galeries existantes
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              {slides.map((slide, idx) => (
                <SlideEditorRow
                  key={slide.id}
                  slide={slide}
                  index={idx}
                  total={slides.length}
                  onMove={(dir) => moveSlide(idx, dir)}
                  onSave={(updated) => updateSlideMutation.mutate(updated)}
                  onDelete={() => deleteSlideMutation.mutate(slide.id)}
                />
              ))}
            </div>
          )}

          {/* Ajout manuel d'une URL média (ex: vidéo MP4 locale /assets/videos/Hotel.mp4) */}
          <form onSubmit={handleAddCustom} className="p-5 rounded-2xl border border-border/70 bg-card/40 space-y-3 text-xs">
            <h3 className="font-semibold text-foreground flex items-center gap-2">
              <Plus size={14} className="text-gold" /> Ajouter un média direct (photo ou vidéo MP4/WebM)
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <input
                type="text"
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                placeholder="/assets/videos/Hotel.mp4 ou /assets/uploads/..."
                className="md:col-span-6 px-3 py-2 rounded-lg bg-background border border-border/80 outline-none"
              />
              <select
                value={customType}
                onChange={(e) => setCustomType(e.target.value as any)}
                className="md:col-span-2 px-3 py-2 rounded-lg bg-background border border-border/80 outline-none"
              >
                <option value="image">Image</option>
                <option value="video">Vidéo MP4/WebM</option>
              </select>
              <input
                type="text"
                value={customCaption}
                onChange={(e) => setCustomCaption(e.target.value)}
                placeholder="Légende facultative"
                className="md:col-span-2 px-3 py-2 rounded-lg bg-background border border-border/80 outline-none"
              />
              <button
                type="submit"
                className="md:col-span-2 px-4 py-2 rounded-lg bg-gold text-slate-950 font-bold cursor-pointer"
              >
                Ajouter
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ONGLET 2 : GALERIES EXISTANTES (CASE « AFFICHER DANS LE HERO ») */}
      {activeTab === 'galleries' && (
        <div className="space-y-4">
          <p className="text-xs text-muted-foreground">
            Cochez « Afficher dans le Hero » sur les photos et vidéos issues de vos événements, séjours et galeries Replay. Une case décochée retire immédiatement le média du diaporama sans supprimer le fichier source.
          </p>
          {galleriesLoading ? (
            <div className="py-12 flex justify-center">
              <Loader2 className="animate-spin text-gold" />
            </div>
          ) : gallerySources.length === 0 ? (
            <div className="p-10 text-center rounded-2xl border border-dashed border-border text-xs text-muted-foreground">
              Aucun média trouvé dans les galeries d&apos;événements et séjours.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {gallerySources.map((item) => (
                <div
                  key={item.media_url}
                  className={`rounded-xl border overflow-hidden transition-all ${
                    item.is_in_hero
                      ? 'border-gold bg-gold/5 shadow-lg shadow-gold/10'
                      : 'border-border/70 bg-card/40'
                  }`}
                >
                  <div className="relative aspect-[16/10] bg-black overflow-hidden">
                    {item.media_type === 'video' ? (
                      <video
                        src={item.media_url}
                        poster={item.poster_url || undefined}
                        muted
                        preload="metadata"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <img src={item.media_url} alt={item.source_label} className="w-full h-full object-cover" />
                    )}
                    <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/75 text-[10px] font-bold uppercase text-gold border border-gold/30 flex items-center gap-1">
                      {item.media_type === 'video' ? <Video size={10} /> : <ImageIcon size={10} />}
                      {item.media_type === 'video' ? 'Vidéo' : 'Photo'}
                    </span>
                    {item.is_in_hero && (
                      <span className="absolute top-2 right-2 px-2 py-0.5 rounded bg-emerald-500 text-slate-950 text-[10px] font-extrabold flex items-center gap-1">
                        <Check size={10} /> Actif Hero
                      </span>
                    )}
                  </div>
                  <div className="p-3.5 space-y-2.5 text-xs">
                    <div className="font-semibold text-foreground truncate" title={item.source_label}>
                      {item.source_label}
                    </div>
                    <label className="flex items-center gap-2 cursor-pointer select-none pt-1">
                      <input
                        type="checkbox"
                        checked={Boolean(item.is_in_hero)}
                        onChange={() => toggleGalleryMediaMutation.mutate(item)}
                        className="w-4 h-4 accent-amber-500 cursor-pointer"
                      />
                      <span className="font-medium text-foreground">
                        Afficher dans le Hero de la page d&apos;accueil
                      </span>
                    </label>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ONGLET 3 : PRÉVISUALISATION EN DIRECT */}
      {activeTab === 'preview' && (
        <div className="space-y-3">
          <div className="text-xs text-muted-foreground">
            Aperçu en temps réel des transitions, durées et lisibilité avec les {activeCount} média(s) actif(s).
          </div>
          <div className="relative h-[440px] rounded-2xl overflow-hidden border border-gold/35 shadow-2xl">
            <DynamicHeroBackground fallbackImage={images.hero} previewSlides={slides} />
            <div className="relative z-10 h-full flex flex-col justify-center p-8 sm:p-12 max-w-xl">
              <div className="text-[11px] uppercase tracking-[0.25em] text-gold font-bold mb-3">
                MDIV Network · Prévisualisation Hero
              </div>
              <h2 className="font-display text-3xl sm:text-4xl font-bold text-white leading-tight">
                Le voyage comme capital. La rencontre, comme stratégie.
              </h2>
              <p className="text-xs text-slate-300 mt-3">
                Les textes, boutons d&apos;action, statistiques et la carte Agenda conservent un contraste optimal sur chaque photo et vidéo.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function SlideEditorRow({
  slide,
  index,
  total,
  onMove,
  onSave,
  onDelete,
}: {
  slide: HeroMediaSlide;
  index: number;
  total: number;
  onMove: (dir: -1 | 1) => void;
  onSave: (payload: Partial<HeroMediaSlide> & { media_url: string }) => void;
  onDelete: () => void;
}) {
  const [durationSec, setDurationSec] = useState(Math.round((slide.duration_ms || 6000) / 1000));
  const [transition, setTransition] = useState<HeroTransitionType>(slide.transition_type || 'crossfade');
  const [altText, setAltText] = useState(slide.alt_text || '');
  const [caption, setCaption] = useState(slide.caption || '');

  return (
    <div
      className={`p-4 rounded-xl border transition-all flex flex-col lg:flex-row gap-4 items-start lg:items-center ${
        slide.is_active ? 'border-gold/35 bg-card/60' : 'border-border/50 bg-muted/10 opacity-70'
      }`}
    >
      {/* Vignette */}
      <div className="w-full sm:w-40 aspect-[16/10] rounded-lg overflow-hidden bg-black border border-border shrink-0 relative">
        {slide.media_type === 'video' ? (
          <video src={slide.media_url} poster={slide.poster_url || undefined} muted preload="metadata" className="w-full h-full object-cover" />
        ) : (
          <img src={slide.media_url} alt={slide.alt_text || ''} className="w-full h-full object-cover" />
        )}
        <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/80 text-[9px] font-bold text-gold uppercase">
          #{index + 1} · {slide.media_type}
        </span>
      </div>

      {/* Configuration */}
      <div className="flex-1 w-full grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
        <div className="sm:col-span-2">
          <div className="text-[10px] uppercase tracking-wider text-gold font-semibold">
            Origine : {slide.source_label || slide.source_type}
          </div>
          <div className="text-[11px] font-mono text-muted-foreground truncate mt-0.5">{slide.media_url}</div>
        </div>

        <div>
          <label className="block text-[10px] uppercase text-muted-foreground mb-1">Durée (sec)</label>
          <input
            type="number"
            min={2}
            max={30}
            value={durationSec}
            onChange={(e) => setDurationSec(Number(e.target.value))}
            className="w-full px-2.5 py-1.5 rounded-md bg-background border border-border outline-none"
          />
        </div>

        <div>
          <label className="block text-[10px] uppercase text-muted-foreground mb-1">Transition</label>
          <select
            value={transition}
            onChange={(e) => setTransition(e.target.value as HeroTransitionType)}
            className="w-full px-2.5 py-1.5 rounded-md bg-background border border-border outline-none"
          >
            {TRANSITIONS.map((tr) => (
              <option key={tr.value} value={tr.value}>{tr.label}</option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-2">
          <input
            type="text"
            value={altText}
            onChange={(e) => setAltText(e.target.value)}
            placeholder="Texte alternatif (SEO & accessibilité)"
            className="w-full px-2.5 py-1.5 rounded-md bg-background border border-border outline-none"
          />
        </div>

        <div className="sm:col-span-2">
          <input
            type="text"
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Légende facultative"
            className="w-full px-2.5 py-1.5 rounded-md bg-background border border-border outline-none"
          />
        </div>
      </div>

      {/* Actions */}
      <div className="flex flex-wrap lg:flex-col items-center gap-1.5 shrink-0">
        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={index === 0}
            onClick={() => onMove(-1)}
            className="p-1.5 rounded border border-border hover:border-gold disabled:opacity-30 cursor-pointer"
            title="Monter"
          >
            <ArrowUp size={13} />
          </button>
          <button
            type="button"
            disabled={index === total - 1}
            onClick={() => onMove(1)}
            className="p-1.5 rounded border border-border hover:border-gold disabled:opacity-30 cursor-pointer"
            title="Descendre"
          >
            <ArrowDown size={13} />
          </button>
          <button
            type="button"
            onClick={() =>
              onSave({
                id: slide.id,
                media_url: slide.media_url,
                is_active: !slide.is_active,
              })
            }
            className={`p-1.5 rounded border cursor-pointer ${
              slide.is_active
                ? 'border-emerald-500/40 text-emerald-400 bg-emerald-500/10'
                : 'border-border text-muted-foreground'
            }`}
            title={slide.is_active ? 'Désactiver du Hero' : 'Activer dans le Hero'}
          >
            {slide.is_active ? <Eye size={13} /> : <EyeOff size={13} />}
          </button>
          <button
            type="button"
            onClick={onDelete}
            className="p-1.5 rounded border border-red-500/30 text-red-400 hover:bg-red-500/15 cursor-pointer"
            title="Retirer du Hero (sans supprimer le fichier)"
          >
            <Trash2 size={13} />
          </button>
        </div>

        <button
          type="button"
          onClick={() =>
            onSave({
              id: slide.id,
              media_url: slide.media_url,
              duration_ms: durationSec * 1000,
              transition_type: transition,
              alt_text: altText,
              caption,
              is_active: slide.is_active,
              status: 'published',
            })
          }
          className="w-full px-3 py-1.5 rounded-md bg-gold text-slate-950 font-bold text-[11px] flex items-center justify-center gap-1 cursor-pointer"
        >
          <Save size={12} /> Sauver
        </button>
      </div>
    </div>
  );
}
