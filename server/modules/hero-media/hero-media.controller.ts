// server/modules/hero-media/hero-media.controller.ts
// Contrôleur HTTP pour /api/hero_media.php (Diaporama public + CMS réservé MDIV Admin)

import type { RequestContext, ParsedRequest } from '../../shared/types/http.types';
import { sendJson, handleHttpError } from '../../shared/errors/error-handler';
import { heroMediaService } from './hero-media.service';
import { requireMdivAdmin } from '../../shared/middleware/rbac.middleware';
import { organizationService } from '../organizations/organization.service';

export class HeroMediaController {
  async handleRequest(ctx: RequestContext, parsed: ParsedRequest) {
    const { req, res, urlObj, method } = ctx;
    const action = urlObj.searchParams.get('action') || parsed.fields?.action || 'list_public';

    try {
      // Action publique uniquement (lecture du diaporama actif)
      if (action === 'list_public' || action === 'public') {
        const slides = heroMediaService.listPublicSlides();
        return sendJson(res, 200, { success: true, data: slides });
      }

      // Toutes les actions d'administration du Hero sont strictement réservées à MDIV Admin
      const actor = requireMdivAdmin(req, res, urlObj);
      if (!actor) return;

      if (action === 'list_admin') {
        return sendJson(res, 200, { success: true, data: heroMediaService.listAllSlides() });
      }

      if (action === 'list_gallery_sources') {
        return sendJson(res, 200, { success: true, data: heroMediaService.listGalleryCandidates() });
      }

      if (action === 'save_slide' && method === 'POST') {
        const saved = heroMediaService.saveSlide(parsed.fields);
        organizationService.logAudit({
          actor_type: 'mdiv_admin',
          actor_id: actor.actorId,
          actor_email: actor.email,
          organization_id: 1,
          action: 'SAVE_HERO_SLIDE',
          resource_type: 'hero_media_slide',
          resource_id: saved.id,
          details: { media_url: saved.media_url, is_active: saved.is_active },
        });
        return sendJson(res, 200, { success: true, data: saved });
      }

      if (action === 'toggle_gallery_media' && method === 'POST') {
        const result = heroMediaService.toggleMediaInHero(parsed.fields);
        organizationService.logAudit({
          actor_type: 'mdiv_admin',
          actor_id: actor.actorId,
          actor_email: actor.email,
          organization_id: 1,
          action: 'TOGGLE_HERO_MEDIA',
          resource_type: 'hero_media_slide',
          details: { media_url: parsed.fields?.media_url, is_active: Boolean(parsed.fields?.is_active) },
        });
        return sendJson(res, 200, { success: true, data: result });
      }

      if (action === 'reorder_slides' && method === 'POST') {
        const ids = Array.isArray(parsed.fields?.ordered_ids) ? parsed.fields.ordered_ids : [];
        const list = heroMediaService.reorderSlides(ids);
        return sendJson(res, 200, { success: true, data: list });
      }

      if (action === 'delete_slide' && method === 'POST') {
        const id = Number(parsed.fields?.id || urlObj.searchParams.get('id') || 0);
        if (!id) return sendJson(res, 400, { success: false, error: 'ID slide requis.' });
        heroMediaService.deleteSlide(id);
        organizationService.logAudit({
          actor_type: 'mdiv_admin',
          actor_id: actor.actorId,
          actor_email: actor.email,
          organization_id: 1,
          action: 'DELETE_HERO_SLIDE',
          resource_type: 'hero_media_slide',
          resource_id: id,
        });
        return sendJson(res, 200, { success: true, message: 'Média retiré du Hero (fichier original préservé).' });
      }

      return sendJson(res, 400, { success: false, error: `Action hero_media inconnue : ${action}` });
    } catch (err) {
      return handleHttpError(res, err);
    }
  }
}

export const heroMediaController = new HeroMediaController();
