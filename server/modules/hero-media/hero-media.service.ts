// server/modules/hero-media/hero-media.service.ts
// Service CMS du diaporama Hero dynamique (connecté aux galeries existantes d'événements et séjours)

import { getDb, saveDb } from '../../database/db-connection';
import type { HeroMediaSlide, HeroTransitionType } from '../../../src/types/organization';

const VALID_TRANSITIONS: HeroTransitionType[] = [
  'crossfade',
  'zoom_in',
  'zoom_out',
  'slide_horizontal',
  'perspective',
];

export interface GalleryMediaCandidate {
  media_url: string;
  media_type: 'image' | 'video';
  event_id: number;
  source_type: 'event' | 'sejour' | 'replay_gallery';
  source_label: string;
  poster_url?: string | null;
  slide_id?: number | null;
  is_in_hero: boolean;
  is_active: boolean;
  sort_order: number;
}

export class HeroMediaService {
  private ensureCollection() {
    const db = getDb();
    if (!Array.isArray(db.hero_media_slides)) {
      db.hero_media_slides = [];
      saveDb();
    }
  }

  private normalizeSlide(raw: any): HeroMediaSlide {
    const transition: HeroTransitionType = VALID_TRANSITIONS.includes(raw.transition_type)
      ? raw.transition_type
      : 'crossfade';
    return {
      id: Number(raw.id),
      event_id: raw.event_id ? Number(raw.event_id) : null,
      source_type: raw.source_type || 'replay_gallery',
      source_label: raw.source_label || null,
      media_type: raw.media_type === 'video' ? 'video' : 'image',
      media_url: String(raw.media_url || ''),
      poster_url: raw.poster_url || null,
      alt_text: raw.alt_text || null,
      caption: raw.caption || null,
      sort_order: Number(raw.sort_order ?? 0),
      duration_ms: Math.max(2000, Math.min(30000, Number(raw.duration_ms || 6000))),
      transition_type: transition,
      is_active: raw.is_active === true || raw.is_active === 1 || raw.is_active === '1',
      status: raw.status === 'draft' ? 'draft' : 'published',
      created_at: raw.created_at,
      updated_at: raw.updated_at || null,
    };
  }

  /**
   * Liste publique : uniquement les médias actifs et publiés, triés par sort_order ASC.
   * Vérifie que l'URL est renseignée. Un média désactivé n'apparaît JAMAIS.
   */
  listPublicSlides(): HeroMediaSlide[] {
    this.ensureCollection();
    const db = getDb();
    return (db.hero_media_slides || [])
      .map((s: any) => this.normalizeSlide(s))
      .filter((s: HeroMediaSlide) => s.is_active && s.status === 'published' && s.media_url.trim() !== '')
      .sort((a: HeroMediaSlide, b: HeroMediaSlide) => a.sort_order - b.sort_order || a.id - b.id);
  }

  /**
   * Liste complète pour MDIV Admin.
   */
  listAllSlides(): HeroMediaSlide[] {
    this.ensureCollection();
    const db = getDb();
    return (db.hero_media_slides || [])
      .map((s: any) => this.normalizeSlide(s))
      .sort((a: HeroMediaSlide, b: HeroMediaSlide) => a.sort_order - b.sort_order || a.id - b.id);
  }

  /**
   * Agrège automatiquement tous les médias issus des galeries existantes d'événements et séjours
   * (image principale + photos et vidéos de replay_data).
   */
  listGalleryCandidates(): GalleryMediaCandidate[] {
    this.ensureCollection();
    const db = getDb();
    const slides = this.listAllSlides();
    const slideByUrl = new Map<string, HeroMediaSlide>();
    for (const s of slides) {
      slideByUrl.set(s.media_url.trim(), s);
    }

    const candidates: GalleryMediaCandidate[] = [];
    const seenUrls = new Set<string>();

    const pushCandidate = (
      mediaUrl: string,
      mediaType: 'image' | 'video',
      eventId: number,
      sourceType: 'event' | 'sejour' | 'replay_gallery',
      sourceLabel: string,
      posterUrl?: string | null
    ) => {
      const clean = String(mediaUrl || '').trim();
      if (!clean || seenUrls.has(clean)) return;
      seenUrls.add(clean);
      const existing = slideByUrl.get(clean);
      candidates.push({
        media_url: clean,
        media_type: mediaType,
        event_id: eventId,
        source_type: sourceType,
        source_label: sourceLabel,
        poster_url: posterUrl || null,
        slide_id: existing?.id ?? null,
        is_in_hero: Boolean(existing && existing.is_active),
        is_active: Boolean(existing?.is_active),
        sort_order: existing?.sort_order ?? 999,
      });
    };

    for (const ev of db.events || []) {
      const eventId = Number(ev.id);
      const isSejour = String(ev.type || '').toLowerCase().includes('séjour') || String(ev.type || '').toLowerCase() === 'sejour';
      const baseSourceType: 'event' | 'sejour' = isSejour ? 'sejour' : 'event';
      const label = `${isSejour ? 'Séjour' : 'Événement'} · ${ev.title || `#${eventId}`}`;

      if (ev.image_url) {
        pushCandidate(ev.image_url, 'image', eventId, baseSourceType, label);
      }

      let replay: any = ev.replay_data;
      if (typeof replay === 'string' && replay.trim()) {
        try {
          replay = JSON.parse(replay);
        } catch {
          replay = null;
        }
      }
      if (replay && typeof replay === 'object') {
        if (replay.hero_video_url) {
          const isVideoFile = /\.(mp4|webm|ogg)(\?.*)?$/i.test(replay.hero_video_url);
          if (isVideoFile) {
            pushCandidate(replay.hero_video_url, 'video', eventId, 'replay_gallery', `${label} (Vidéo Replay)`, ev.image_url || null);
          }
        }
        if (Array.isArray(replay.photos)) {
          for (const photoUrl of replay.photos) {
            if (typeof photoUrl === 'string' && photoUrl.trim()) {
              pushCandidate(photoUrl, 'image', eventId, 'replay_gallery', `${label} (Galerie)`);
            }
          }
        }
        if (Array.isArray(replay.highlights)) {
          for (const h of replay.highlights) {
            if (h?.image_url) {
              pushCandidate(h.image_url, 'image', eventId, 'replay_gallery', `${label} (Moment fort)`);
            }
          }
        }
      }
    }

    return candidates;
  }

  saveSlide(payload: any): HeroMediaSlide {
    this.ensureCollection();
    const db = getDb();
    const mediaUrl = String(payload.media_url || '').trim();
    if (!mediaUrl) {
      throw Object.assign(new Error("L'URL du média est obligatoire."), { statusCode: 400 });
    }

    const now = new Date().toISOString();
    const id = payload.id ? Number(payload.id) : null;
    let existingIdx = -1;

    if (id) {
      existingIdx = db.hero_media_slides.findIndex((s: any) => Number(s.id) === id);
    } else {
      existingIdx = db.hero_media_slides.findIndex((s: any) => String(s.media_url).trim() === mediaUrl);
    }

    const mediaType = payload.media_type === 'video' || /\.(mp4|webm|ogg)(\?.*)?$/i.test(mediaUrl) ? 'video' : 'image';
    const transition: HeroTransitionType = VALID_TRANSITIONS.includes(payload.transition_type)
      ? payload.transition_type
      : 'crossfade';

    if (existingIdx !== -1) {
      const current = db.hero_media_slides[existingIdx];
      db.hero_media_slides[existingIdx] = {
        ...current,
        event_id: payload.event_id !== undefined ? (payload.event_id ? Number(payload.event_id) : null) : current.event_id,
        source_type: payload.source_type ?? current.source_type,
        source_label: payload.source_label !== undefined ? payload.source_label : current.source_label,
        media_type: mediaType,
        media_url: mediaUrl,
        poster_url: payload.poster_url !== undefined ? payload.poster_url : current.poster_url,
        alt_text: payload.alt_text !== undefined ? payload.alt_text : current.alt_text,
        caption: payload.caption !== undefined ? payload.caption : current.caption,
        sort_order: payload.sort_order !== undefined ? Number(payload.sort_order) : current.sort_order,
        duration_ms: payload.duration_ms !== undefined ? Math.max(2000, Number(payload.duration_ms)) : current.duration_ms,
        transition_type: payload.transition_type ? transition : current.transition_type,
        is_active: payload.is_active !== undefined ? Boolean(payload.is_active) : current.is_active,
        status: payload.status === 'draft' ? 'draft' : 'published',
        updated_at: now,
      };
      saveDb();
      return this.normalizeSlide(db.hero_media_slides[existingIdx]);
    }

    const nextId = db.hero_media_slides.reduce((m: number, s: any) => Math.max(m, Number(s.id) || 0), 0) + 1;
    const maxOrder = db.hero_media_slides.reduce((m: number, s: any) => Math.max(m, Number(s.sort_order) || 0), 0);

    const created = {
      id: nextId,
      event_id: payload.event_id ? Number(payload.event_id) : null,
      source_type: payload.source_type || 'replay_gallery',
      source_label: payload.source_label || null,
      media_type: mediaType,
      media_url: mediaUrl,
      poster_url: payload.poster_url || null,
      alt_text: payload.alt_text || null,
      caption: payload.caption || null,
      sort_order: payload.sort_order !== undefined ? Number(payload.sort_order) : maxOrder + 1,
      duration_ms: Math.max(2000, Number(payload.duration_ms || 6000)),
      transition_type: transition,
      is_active: payload.is_active !== false,
      status: payload.status === 'draft' ? 'draft' : 'published',
      created_at: now,
      updated_at: now,
    };

    db.hero_media_slides.push(created);
    saveDb();
    return this.normalizeSlide(created);
  }

  toggleMediaInHero(payload: {
    media_url: string;
    is_active: boolean;
    event_id?: number | null;
    source_type?: 'event' | 'sejour' | 'replay_gallery' | 'custom';
    source_label?: string | null;
    media_type?: 'image' | 'video';
    poster_url?: string | null;
    alt_text?: string | null;
  }): HeroMediaSlide | { removed: true; media_url: string } {
    this.ensureCollection();
    const db = getDb();
    const cleanUrl = String(payload.media_url || '').trim();
    if (!cleanUrl) throw Object.assign(new Error('media_url requis.'), { statusCode: 400 });

    const existing = db.hero_media_slides.find((s: any) => String(s.media_url).trim() === cleanUrl);
    if (existing) {
      existing.is_active = Boolean(payload.is_active);
      existing.updated_at = new Date().toISOString();
      saveDb();
      return this.normalizeSlide(existing);
    }

    if (!payload.is_active) {
      return { removed: true, media_url: cleanUrl };
    }

    return this.saveSlide({
      ...payload,
      media_url: cleanUrl,
      is_active: true,
      status: 'published',
    });
  }

  reorderSlides(orderedIds: number[]): HeroMediaSlide[] {
    this.ensureCollection();
    const db = getDb();
    orderedIds.forEach((id, idx) => {
      const slide = db.hero_media_slides.find((s: any) => Number(s.id) === Number(id));
      if (slide) {
        slide.sort_order = idx + 1;
        slide.updated_at = new Date().toISOString();
      }
    });
    saveDb();
    return this.listAllSlides();
  }

  deleteSlide(id: number): boolean {
    this.ensureCollection();
    const db = getDb();
    const before = db.hero_media_slides.length;
    db.hero_media_slides = db.hero_media_slides.filter((s: any) => Number(s.id) !== Number(id));
    saveDb();
    return db.hero_media_slides.length < before;
  }

  /**
   * Nettoie les slides Hero si un média est retiré d'une galerie ou un événement supprimé.
   */
  removeSlidesByMediaUrl(mediaUrl: string) {
    this.ensureCollection();
    const db = getDb();
    const clean = String(mediaUrl || '').trim();
    db.hero_media_slides = db.hero_media_slides.filter((s: any) => String(s.media_url).trim() !== clean);
    saveDb();
  }
}

export const heroMediaService = new HeroMediaService();
