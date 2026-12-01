// server/modules/organizations/organization.controller.ts
// Contrôleur HTTP pour /api/organizations.php (Admin MDIV), /api/business_auth.php et /api/business.php

import type { RequestContext, ParsedRequest } from '../../shared/types/http.types';
import { sendJson, handleHttpError } from '../../shared/errors/error-handler';
import { organizationService } from './organization.service';
import { eventService } from '../events/event.service';
import {
  requireMdivAdmin,
  requireAuthenticatedActor,
  assertGeneralPermission,
  assertEventOwnership,
} from '../../shared/middleware/rbac.middleware';
import { GENERAL_PERMISSIONS_CATALOG, EVENT_MODULES_CATALOG } from '../../../src/types/organization';

export class OrganizationController {
  // ─── 1. /api/organizations.php (STRICTEMENT RÉSERVÉ ADMIN MDIV) ───────────
  async handleOrganizationsAdmin(ctx: RequestContext, parsed: ParsedRequest) {
    const { req, res, urlObj, method } = ctx;
    const action = urlObj.searchParams.get('action') || parsed.fields?.action || 'list';

    const actor = requireMdivAdmin(req, res, urlObj);
    if (!actor) return;

    try {
      if (action === 'catalog') {
        return sendJson(res, 200, {
          success: true,
          data: {
            general: GENERAL_PERMISSIONS_CATALOG,
            event_modules: EVENT_MODULES_CATALOG,
          },
        });
      }

      if (action === 'list') {
        const result = organizationService.listOrganizations({
          search: urlObj.searchParams.get('search') || undefined,
          status: urlObj.searchParams.get('status') || undefined,
          org_type: urlObj.searchParams.get('org_type') || undefined,
          page: Number(urlObj.searchParams.get('page') || 1),
          limit: Number(urlObj.searchParams.get('limit') || 20),
          include_owner: urlObj.searchParams.get('include_owner') !== '0',
        });
        return sendJson(res, 200, { success: true, ...result });
      }

      if (action === 'get') {
        const id = Number(urlObj.searchParams.get('id') || parsed.fields?.id || 0);
        if (!id) return sendJson(res, 400, { success: false, error: 'ID organisation requis.' });
        const org = organizationService.getOrganizationById(id);
        if (!org) return sendJson(res, 404, { success: false, error: 'Organisation introuvable.' });
        return sendJson(res, 200, { success: true, data: org });
      }

      if (action === 'create' && method === 'POST') {
        const created = organizationService.createOrganization(parsed.fields, actor);
        return sendJson(res, 201, { success: true, data: created, message: 'Organisation créée avec succès.' });
      }

      if (action === 'update' && method === 'POST') {
        const id = Number(parsed.fields?.id || urlObj.searchParams.get('id') || 0);
        if (!id) return sendJson(res, 400, { success: false, error: 'ID organisation requis.' });
        const updated = organizationService.updateOrganization(id, parsed.fields, actor);
        return sendJson(res, 200, { success: true, data: updated, message: 'Organisation mise à jour.' });
      }

      if (action === 'toggle_status' && method === 'POST') {
        const id = Number(parsed.fields?.id || 0);
        const status = parsed.fields?.status === 'suspended' ? 'suspended' : 'active';
        if (!id) return sendJson(res, 400, { success: false, error: 'ID organisation requis.' });
        const updated = organizationService.updateOrganization(id, { status }, actor);
        return sendJson(res, 200, {
          success: true,
          data: updated,
          message: status === 'suspended' ? 'Organisation suspendue (données préservées).' : 'Organisation réactivée.',
        });
      }

      if (action === 'save_permissions' && method === 'POST') {
        const orgId = Number(parsed.fields?.organization_id || parsed.fields?.id || 0);
        if (!orgId) return sendJson(res, 400, { success: false, error: 'organization_id requis.' });
        const matrix = organizationService.savePermissionsMatrix(orgId, parsed.fields?.permissions || parsed.fields, actor);
        return sendJson(res, 200, { success: true, data: matrix, message: 'Permissions enregistrées avec succès.' });
      }

      if (action === 'create_user' && method === 'POST') {
        const orgId = Number(parsed.fields?.organization_id || 0);
        if (!orgId) return sendJson(res, 400, { success: false, error: 'organization_id requis.' });
        const user = organizationService.createOrganizationUser(orgId, parsed.fields, actor);
        return sendJson(res, 201, { success: true, data: user, message: 'Compte Business créé.' });
      }

      if (action === 'update_user' && method === 'POST') {
        const userId = Number(parsed.fields?.id || parsed.fields?.user_id || 0);
        if (!userId) return sendJson(res, 400, { success: false, error: 'user_id requis.' });
        const user = organizationService.updateOrganizationUser(userId, parsed.fields, actor);
        return sendJson(res, 200, { success: true, data: user, message: 'Compte Business mis à jour.' });
      }

      if (action === 'org_events') {
        const orgId = Number(urlObj.searchParams.get('organization_id') || urlObj.searchParams.get('id') || 0);
        if (!orgId) return sendJson(res, 400, { success: false, error: 'organization_id requis.' });
        const events = eventService.getEventsByOrganization(orgId, true);
        return sendJson(res, 200, { success: true, data: events });
      }

      if (action === 'audit_logs') {
        const orgId = urlObj.searchParams.get('organization_id')
          ? Number(urlObj.searchParams.get('organization_id'))
          : undefined;
        const limit = Number(urlObj.searchParams.get('limit') || 100);
        const logs = organizationService.getAuditLogs(orgId, limit);
        return sendJson(res, 200, { success: true, data: logs });
      }

      return sendJson(res, 400, { success: false, error: `Action non reconnue : ${action}` });
    } catch (err) {
      return handleHttpError(res, err);
    }
  }

  // ─── 2. /api/business_auth.php (AUTHENTIFICATION COMPTE BUSINESS) ─────────
  async handleBusinessAuth(ctx: RequestContext, parsed: ParsedRequest) {
    const { req, res, urlObj, method } = ctx;
    const action = urlObj.searchParams.get('action') || parsed.fields?.action || '';

    try {
      if (action === 'login' && method === 'POST') {
        const email = parsed.fields?.email || parsed.fields?.identifier || '';
        const password = parsed.fields?.password || '';
        const session = organizationService.loginBusiness(email, password);
        res.setHeader(
          'Set-Cookie',
          `mdiv_business_jwt=${encodeURIComponent(session.token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 7}`
        );
        return sendJson(res, 200, { success: true, ...session });
      }

      if (action === 'logout') {
        res.setHeader(
          'Set-Cookie',
          'mdiv_business_jwt=; Path=/; HttpOnly; SameSite=Lax; Expires=Thu, 01 Jan 1970 00:00:00 GMT'
        );
        return sendJson(res, 200, { success: true, message: 'Déconnexion réussie.' });
      }

      if (action === 'forgot_password' && method === 'POST') {
        const result = organizationService.requestBusinessPasswordReset(parsed.fields?.email || '');
        return sendJson(res, 200, result);
      }

      if (action === 'reset_password' && method === 'POST') {
        const result = organizationService.resetBusinessPasswordWithToken(
          parsed.fields?.token || '',
          parsed.fields?.new_password || ''
        );
        return sendJson(res, 200, result);
      }

      if (action === 'me' || action === 'check') {
        const actor = requireAuthenticatedActor(req, res, urlObj, 'business');
        if (!actor) return;
        if (actor.accountType !== 'business_user') {
          return sendJson(res, 403, {
            success: false,
            code: 'BUSINESS_ACCOUNT_REQUIRED',
            error: "Cet espace est réservé aux comptes Business d'organisation.",
          });
        }
        const session = organizationService.getBusinessSession(actor.actorId);
        return sendJson(res, 200, { success: true, authenticated: true, ...session });
      }

      if (action === 'change_password' && method === 'POST') {
        const actor = requireAuthenticatedActor(req, res, urlObj, 'business');
        if (!actor) return;
        if (actor.accountType !== 'business_user') {
          return sendJson(res, 403, { success: false, error: 'Action réservée aux comptes Business.' });
        }
        const result = organizationService.changeBusinessPassword(
          actor.actorId,
          parsed.fields?.current_password || '',
          parsed.fields?.new_password || ''
        );
        return sendJson(res, 200, result);
      }

      return sendJson(res, 400, { success: false, error: `Action business_auth invalide : ${action}` });
    } catch (err) {
      return handleHttpError(res, err);
    }
  }

  // ─── 3. /api/business.php (ESPACE BUSINESS CLOISONNÉ PAR ORGANISATION) ─────
  async handleBusinessApi(ctx: RequestContext, parsed: ParsedRequest) {
    const { req, res, urlObj, method } = ctx;
    const action = urlObj.searchParams.get('action') || parsed.fields?.action || 'dashboard';

    const actor = requireAuthenticatedActor(req, res, urlObj, 'business');
    if (!actor) return;

    try {
      if (action === 'dashboard') {
        const data = organizationService.getBusinessDashboard(actor);
        return sendJson(res, 200, { success: true, data });
      }

      if (action === 'organization') {
        if (method === 'GET') {
          const org = organizationService.getOrganizationById(actor.organizationId);
          return sendJson(res, 200, { success: true, data: org });
        }
        if (method === 'POST') {
          // Un compte Business ne peut jamais modifier ses propres permissions ni son statut
          if (parsed.fields?.permissions || parsed.fields?.status) {
            return sendJson(res, 403, {
              success: false,
              code: 'FORBIDDEN_FIELD',
              error: 'Vous ne pouvez pas modifier vos propres permissions ni le statut de votre organisation.',
            });
          }
          const updated = organizationService.updateOrganization(actor.organizationId, parsed.fields, actor);
          return sendJson(res, 200, { success: true, data: updated, message: 'Informations mises à jour.' });
        }
      }

      // Blocage explicite si un Business tente d'appeler save_permissions sur /api/business.php
      if (action === 'save_permissions' || action === 'create_organization' || action === 'create_user') {
        return sendJson(res, 403, {
          success: false,
          code: 'ADMIN_ONLY',
          error: "Opération strictement réservée à l'administration MDIV.",
        });
      }

      // ─── GESTION ÉVÉNEMENTS BUSINESS (CLOISONNEMENT STRICT) ───────────────
      if (action === 'events') {
        if (!assertGeneralPermission(actor, res, 'events', 'view')) return;
        const data = eventService.getEventsByOrganization(actor.organizationId, true);
        return sendJson(res, 200, { success: true, data });
      }

      if (action === 'create_event' && method === 'POST') {
        if (!assertGeneralPermission(actor, res, 'events', 'create')) return;
        // Forcer strictement organization_id = actor.organizationId (jamais choisi librement!)
        const safePayload = {
          ...parsed.fields,
          id: undefined,
          organization_id: actor.organizationId,
          created_by_user_id: actor.actorId,
          // Par défaut brouillon ou en attente de validation MDIV pour les comptes Business
          publication_status:
            actor.accountType === 'mdiv_admin'
              ? parsed.fields?.publication_status || 'published'
              : parsed.fields?.publication_status === 'pending_review'
              ? 'pending_review'
              : 'draft',
        };
        const created = eventService.saveEvent(safePayload);
        organizationService.logAudit({
          actor_type: actor.accountType,
          actor_id: actor.actorId,
          actor_email: actor.email,
          organization_id: actor.organizationId,
          action: 'CREATE_EVENT',
          resource_type: 'event',
          resource_id: created.id,
          details: { title: created.title, publication_status: created.publication_status },
        });
        return sendJson(res, 201, { success: true, id: created.id, event: created });
      }

      if (action === 'update_event' && method === 'POST') {
        if (!assertGeneralPermission(actor, res, 'events', 'edit')) return;
        const eventId = Number(parsed.fields?.id || 0);
        if (!eventId) return sendJson(res, 400, { success: false, error: 'ID événement requis.' });
        const existing = assertEventOwnership(actor, res, eventId);
        if (!existing) return;

        // Interdire le changement d'organization_id
        if (
          parsed.fields?.organization_id !== undefined &&
          Number(parsed.fields.organization_id) !== Number(existing.organization_id)
        ) {
          return sendJson(res, 403, {
            success: false,
            code: 'FORBIDDEN_OWNERSHIP_CHANGE',
            error: "Impossible de transférer la propriété d'un événement vers une autre organisation.",
          });
        }

        // Un Business ne peut pas auto-publier un événement sans validation MDIV (sauf rester sur son statut actuel ou demander validation)
        let nextPubStatus = existing.publication_status || 'draft';
        if (actor.accountType === 'mdiv_admin' && parsed.fields?.publication_status) {
          nextPubStatus = parsed.fields.publication_status;
        } else if (
          parsed.fields?.publication_status === 'draft' ||
          parsed.fields?.publication_status === 'pending_review' ||
          parsed.fields?.publication_status === 'archived'
        ) {
          nextPubStatus = parsed.fields.publication_status;
        }

        const updated = eventService.saveEvent({
          ...parsed.fields,
          id: eventId,
          organization_id: existing.organization_id,
          created_by_user_id: existing.created_by_user_id,
          publication_status: nextPubStatus,
        });

        organizationService.logAudit({
          actor_type: actor.accountType,
          actor_id: actor.actorId,
          actor_email: actor.email,
          organization_id: actor.organizationId,
          action: 'UPDATE_EVENT',
          resource_type: 'event',
          resource_id: eventId,
          details: { title: updated.title, publication_status: updated.publication_status },
        });

        return sendJson(res, 200, { success: true, event: updated });
      }

      if (action === 'delete_event' && method === 'POST') {
        if (!assertGeneralPermission(actor, res, 'events', 'delete')) return;
        const eventId = Number(parsed.fields?.id || urlObj.searchParams.get('id') || 0);
        if (!eventId) return sendJson(res, 400, { success: false, error: 'ID événement requis.' });
        const existing = assertEventOwnership(actor, res, eventId);
        if (!existing) return;

        eventService.deleteEvent(eventId);
        organizationService.logAudit({
          actor_type: actor.accountType,
          actor_id: actor.actorId,
          actor_email: actor.email,
          organization_id: actor.organizationId,
          action: 'DELETE_EVENT',
          resource_type: 'event',
          resource_id: eventId,
          details: { title: existing.title },
        });
        return sendJson(res, 200, { success: true, message: 'Événement supprimé.' });
      }

      return sendJson(res, 400, { success: false, error: `Action business non reconnue : ${action}` });
    } catch (err) {
      return handleHttpError(res, err);
    }
  }
}

export const organizationController = new OrganizationController();
