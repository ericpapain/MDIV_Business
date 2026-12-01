// server/modules/events/event.controller.ts
// Contrôleur HTTP sécurisé RBAC + Isolation multi-organisations pour MDIV EVENT ENGINE

import type { RequestContext, ParsedRequest } from '../../shared/types/http.types';
import { sendJson, handleHttpError } from '../../shared/errors/error-handler';
import { eventService } from './event.service';
import { getDb } from '../../database/db-connection';
import {
  requireMdivAdmin,
  requireAuthenticatedActor,
  resolveRbacActor,
  assertGeneralPermission,
  assertEventModulePermission,
  assertEventOwnership,
} from '../../shared/middleware/rbac.middleware';
import { organizationService } from '../organizations/organization.service';

export class EventController {
  // 1. API Publique des événements (/api-public.php?action=events | event_stats)
  async handlePublicEvents(ctx: RequestContext) {
    try {
      const action = ctx.urlObj.searchParams.get('action');
      if (action === 'event_stats') {
        const eventId = Number(ctx.urlObj.searchParams.get('event_id') || ctx.urlObj.searchParams.get('id') || 0);
        if (!eventId) return sendJson(ctx.res, 400, { success: false, error: 'event_id requis' });
        const stats = eventService.getEventPublicStats(eventId);
        if (!stats || stats.publication_status !== 'published') {
          return sendJson(ctx.res, 404, { success: false, error: 'Événement introuvable ou non publié' });
        }
        return sendJson(ctx.res, 200, { success: true, data: stats });
      }

      const type = ctx.urlObj.searchParams.get('type') || undefined;
      // En public : uniquement les événements publiés !
      const data = eventService.getEvents(type, { includeUnpublished: false });
      return sendJson(ctx.res, 200, { success: true, data });
    } catch (err) {
      return handleHttpError(ctx.res, err);
    }
  }

  // 2. API Admin MDIV des événements (/api-admin.php?action=events | add_event | edit_event | delete_event | update_publication_status)
  async handleAdminEvents(ctx: RequestContext, parsed: ParsedRequest) {
    const { req, res, method, urlObj } = ctx;
    const action = urlObj.searchParams.get('action');

    const actor = requireMdivAdmin(req, res, urlObj);
    if (!actor) return;

    try {
      if (action === 'events' || (!action && method === 'GET')) {
        const orgParam = urlObj.searchParams.get('organization_id');
        const type = urlObj.searchParams.get('type') || undefined;
        const data = eventService.getEvents(type, {
          includeUnpublished: true,
          organizationId: orgParam ? Number(orgParam) : undefined,
        });
        return sendJson(res, 200, { success: true, data });
      }

      if (action === 'add_event' || action === 'edit_event') {
        const saved = eventService.saveEvent({
          ...parsed.fields,
          organization_id: parsed.fields?.organization_id ? Number(parsed.fields.organization_id) : undefined,
          created_by_user_id: actor.actorId,
        });
        organizationService.logAudit({
          actor_type: 'mdiv_admin',
          actor_id: actor.actorId,
          actor_email: actor.email,
          organization_id: saved.organization_id,
          action: action === 'add_event' ? 'CREATE_EVENT' : 'UPDATE_EVENT',
          resource_type: 'event',
          resource_id: saved.id,
          details: { title: saved.title, publication_status: saved.publication_status },
        });
        return sendJson(res, 200, { success: true, id: saved.id, event: saved });
      }

      if (action === 'update_publication_status' && method === 'POST') {
        const id = Number(parsed.fields?.id || 0);
        const pubStatus = parsed.fields?.publication_status;
        if (!id || !['draft', 'pending_review', 'published', 'archived'].includes(pubStatus)) {
          return sendJson(res, 400, { success: false, error: 'id et publication_status valides requis.' });
        }
        const saved = eventService.saveEvent({ id, publication_status: pubStatus });
        organizationService.logAudit({
          actor_type: 'mdiv_admin',
          actor_id: actor.actorId,
          actor_email: actor.email,
          organization_id: saved.organization_id,
          action: 'UPDATE_PUBLICATION_STATUS',
          resource_type: 'event',
          resource_id: id,
          details: { publication_status: pubStatus },
        });
        return sendJson(res, 200, { success: true, event: saved });
      }

      if (action === 'delete_event') {
        const id = Number(parsed.fields?.id || urlObj.searchParams.get('id') || 0);
        if (!id) throw new Error("ID d'événement manquant");
        const ev = eventService.getEventById(id, true);
        eventService.deleteEvent(id);
        organizationService.logAudit({
          actor_type: 'mdiv_admin',
          actor_id: actor.actorId,
          actor_email: actor.email,
          organization_id: ev?.organization_id || 1,
          action: 'DELETE_EVENT',
          resource_type: 'event',
          resource_id: id,
          details: { title: ev?.title },
        });
        return sendJson(res, 200, { success: true });
      }

      return sendJson(res, 400, { error: `Action admin non reconnue : ${action}` });
    } catch (err) {
      return handleHttpError(res, err);
    }
  }

  // 3. API Centralisée Event Engine (/api/event_engine.php) avec RBAC & Isolation stricte
  async handleEventEngine(ctx: RequestContext, parsed: ParsedRequest) {
    const { req, res, method, urlObj } = ctx;
    const action = urlObj.searchParams.get('action') || parsed.fields?.action;
    const db = getDb();

    try {
      // ─── ACTIONS PUBLIQUES (SANS CONNEXION CRM, UNIQUEMENT ÉVÉNEMENTS PUBLIÉS) ───
      if (action === 'get_event') {
        const id = Number(urlObj.searchParams.get('id') || parsed.fields?.id || 0);
        if (!id) return sendJson(res, 400, { success: false, error: 'ID événement requis' });

        // Si authentifié (Admin MDIV ou Business propriétaire), autoriser lecture des brouillons
        const { actor } = resolveRbacActor(req, urlObj);
        const rawEvent = eventService.getEventById(id, true);
        if (!rawEvent) return sendJson(res, 404, { success: false, error: 'Événement non trouvé' });

        const isPublished = (rawEvent.publication_status || 'published') === 'published';
        if (!isPublished) {
          if (!actor) {
            return sendJson(res, 404, { success: false, error: 'Événement non publié ou privé.' });
          }
          if (actor.accountType === 'business_user' && Number(rawEvent.organization_id) !== Number(actor.organizationId)) {
            return sendJson(res, 403, { success: false, code: 'TENANT_ISOLATION_VIOLATION', error: 'Accès refusé à cet événement.' });
          }
        }
        return sendJson(res, 200, { success: true, data: rawEvent });
      }

      if (action === 'get_public_stats') {
        const id = Number(urlObj.searchParams.get('event_id') || urlObj.searchParams.get('id') || 0);
        if (!id) return sendJson(res, 400, { success: false, error: 'event_id requis' });
        const stats = eventService.getEventPublicStats(id);
        if (!stats || stats.publication_status !== 'published') {
          return sendJson(res, 404, { success: false, error: 'Événement introuvable ou non publié' });
        }
        return sendJson(res, 200, { success: true, data: stats });
      }

      if (action === 'register' && method === 'POST') {
        const result = await eventService.registerAttendee(parsed.fields);
        return sendJson(res, 200, result);
      }

      if (action === 'self_check_in' && method === 'POST') {
        const eventId = Number(parsed.fields?.event_id);
        const emailQuery = parsed.fields?.email_query;
        if (!eventId || !emailQuery) throw new Error('event_id et email_query requis');
        const result = eventService.selfCheckInAttendee(eventId, emailQuery);
        return sendJson(res, 200, {
          success: true,
          data: result.attendee,
          already_checked_in: result.already_checked_in,
          message: result.already_checked_in
            ? `Bienvenue ${result.attendee.first_name} ! Vous êtes déjà enregistré.`
            : `Bienvenue ${result.attendee.first_name} ${result.attendee.last_name} ! Présence confirmée.`,
        });
      }

      if (action === 'get_public_tombola_prizes' || action === 'tombola_prizes') {
        const eventId = urlObj.searchParams.get('event_id') || parsed.fields?.event_id;
        const prizes = eventService.getPublicTombolaPrizes(eventId ? Number(eventId) : undefined);
        return sendJson(res, 200, { success: true, data: prizes });
      }

      if (action === 'get_tombola_history') {
        const eventId = Number(urlObj.searchParams.get('event_id') || parsed.fields?.event_id || 0);
        if (!eventId) return sendJson(res, 400, { success: false, error: 'event_id requis' });
        const { actor } = resolveRbacActor(req, urlObj);
        const ev = eventService.getEventById(eventId, true);
        if (!ev) return sendJson(res, 404, { success: false, error: 'Événement introuvable' });
        const isPub = (ev.publication_status || 'published') === 'published';
        if (!isPub) {
          if (!actor) return sendJson(res, 404, { success: false, error: 'Événement non publié' });
          if (actor.accountType === 'business_user' && Number(ev.organization_id) !== Number(actor.organizationId)) {
            return sendJson(res, 403, { success: false, error: 'Accès refusé' });
          }
        }
        const history = eventService.getTombolaHistory(eventId);
        // Masquer les emails des gagnants côté public non authentifié
        const safeDraws = actor
          ? history.draws
          : (history.draws || []).map((d: any) => ({ ...d, winner_email: undefined }));
        return sendJson(res, 200, {
          success: true,
          prizes: history.prizes,
          draws: safeDraws,
          data: { ...history, draws: safeDraws },
        });
      }

      if (action === 'get_networking_wall') {
        const eventId = Number(urlObj.searchParams.get('event_id') || parsed.fields?.event_id || 0);
        if (!eventId) throw new Error('event_id requis');
        const ev = eventService.getEventById(eventId, false);
        if (!ev) return sendJson(res, 404, { success: false, error: 'Événement non publié ou introuvable.' });
        const sector = urlObj.searchParams.get('sector') || undefined;
        const search = urlObj.searchParams.get('search') || undefined;
        const wall = eventService.getNetworkingWall(eventId, { sector, search });
        return sendJson(res, 200, { success: true, data: wall });
      }

      if (action === 'get_live_state') {
        const eventId = Number(urlObj.searchParams.get('event_id') || parsed.fields?.event_id || 0);
        if (!eventId) throw new Error('event_id requis');
        const liveState = eventService.getLiveState(eventId);
        return sendJson(res, 200, { success: true, ...liveState, data: liveState });
      }

      if (action === 'submit_pitch' && method === 'POST') {
        const pitch = eventService.submitPitch(parsed.fields);
        return sendJson(res, 200, { success: true, data: pitch, message: 'Candidature au pitch transmise avec succès.' });
      }

      if (action === 'book_meeting' && method === 'POST') {
        const result = eventService.bookMeeting(parsed.fields);
        return sendJson(res, 200, { success: true, ...result, message: 'Rendez-vous 1-to-1 confirmé et synchronisé avec le CRM.' });
      }

      if (action === 'get_meeting_slots') {
        const eventId = Number(urlObj.searchParams.get('event_id') || parsed.fields?.event_id || 0);
        if (!eventId) throw new Error('event_id requis');
        const partnerId = urlObj.searchParams.get('partner_id') ? Number(urlObj.searchParams.get('partner_id')) : undefined;
        const slots = eventService.getMeetingSlots(eventId, partnerId);
        return sendJson(res, 200, { success: true, data: slots });
      }

      // ─── ACTIONS PROTÉGÉES (AUTHENTIFICATION + ISOLATION + PERMISSION EXACTE) ───
      const actor = requireAuthenticatedActor(req, res, urlObj);
      if (!actor) return;

      // --- CATALOGUE / CONFIGURATION MODULES ---
      if (action === 'update_features' && method === 'POST') {
        const eventId = Number(parsed.fields?.event_id || parsed.fields?.id || 0);
        if (!eventId) return sendJson(res, 400, { success: false, error: 'event_id requis' });
        if (!assertEventModulePermission(actor, res, 'catalog', 'edit')) return;
        const ev = assertEventOwnership(actor, res, eventId);
        if (!ev) return;

        const saved = eventService.saveEvent({
          id: eventId,
          features_config: parsed.fields?.features_config ?? ev.features_config,
          max_attendees: parsed.fields?.max_attendees !== undefined ? parsed.fields.max_attendees : ev.max_attendees,
          is_registration_open: parsed.fields?.is_registration_open !== undefined ? parsed.fields.is_registration_open : ev.is_registration_open,
        });
        return sendJson(res, 200, { success: true, data: saved });
      }

      // --- DUPLICATION / ARCHIVAGE ÉVÉNEMENT ---
      if (action === 'duplicate_event' && method === 'POST') {
        const eventId = Number(parsed.fields?.event_id || parsed.fields?.id || 0);
        if (!eventId) return sendJson(res, 400, { success: false, error: 'event_id requis' });
        if (!assertGeneralPermission(actor, res, 'events', 'create')) return;
        const ev = assertEventOwnership(actor, res, eventId);
        if (!ev) return;

        const dupEvent = eventService.duplicateEvent(eventId);
        if (actor.accountType === 'business_user') {
          dupEvent.organization_id = actor.organizationId;
          dupEvent.publication_status = 'draft';
        }
        return sendJson(res, 200, { success: true, data: dupEvent, message: 'Événement dupliqué avec succès' });
      }

      if (action === 'archive_event' && method === 'POST') {
        const eventId = Number(parsed.fields?.event_id || parsed.fields?.id || 0);
        if (!eventId) return sendJson(res, 400, { success: false, error: 'event_id requis' });
        if (!assertGeneralPermission(actor, res, 'events', 'edit')) return;
        const ev = assertEventOwnership(actor, res, eventId);
        if (!ev) return;

        const archEvent = eventService.archiveEvent(eventId);
        return sendJson(res, 200, { success: true, data: archEvent, message: "Statut d'archivage mis à jour" });
      }

      // --- CONSTRUCTEUR DE QUESTIONS PERSONNALISÉES (MODULE: custom_fields) ---
      if (action === 'get_custom_fields') {
        const eventId = Number(urlObj.searchParams.get('event_id') || parsed.fields?.event_id || 0);
        if (!eventId) return sendJson(res, 400, { success: false, error: 'event_id requis' });
        if (!assertEventModulePermission(actor, res, 'custom_fields', 'view')) return;
        if (!assertEventOwnership(actor, res, eventId)) return;
        const fields = eventService.getCustomFields(eventId);
        return sendJson(res, 200, { success: true, data: fields });
      }

      if (action === 'save_custom_field' && method === 'POST') {
        const eventId = Number(parsed.fields?.event_id || 0);
        if (!eventId) return sendJson(res, 400, { success: false, error: 'event_id requis' });
        const permAction = parsed.fields?.id || parsed.fields?.field?.id ? 'edit' : 'create';
        if (!assertEventModulePermission(actor, res, 'custom_fields', permAction)) return;
        if (!assertEventOwnership(actor, res, eventId)) return;
        const saved = eventService.saveCustomField(eventId, parsed.fields);
        return sendJson(res, 200, { success: true, data: saved });
      }

      if (action === 'delete_custom_field' && method === 'POST') {
        const fieldId = Number(parsed.fields?.field_id || parsed.fields?.id || urlObj.searchParams.get('id') || 0);
        if (!fieldId) return sendJson(res, 400, { success: false, error: 'ID de champ requis' });
        const fieldRow = (db.event_custom_fields || []).find((f: any) => Number(f.id) === fieldId);
        if (!fieldRow) return sendJson(res, 404, { success: false, error: 'Champ introuvable.' });
        if (!assertEventModulePermission(actor, res, 'custom_fields', 'delete')) return;
        if (!assertEventOwnership(actor, res, Number(fieldRow.event_id))) return;
        eventService.deleteCustomField(fieldId);
        return sendJson(res, 200, { success: true, message: 'Question supprimée avec succès' });
      }

      if (action === 'duplicate_custom_field' && method === 'POST') {
        const eventId = Number(parsed.fields?.event_id || 0);
        const fieldId = Number(parsed.fields?.field_id || parsed.fields?.id || 0);
        if (!eventId || !fieldId) return sendJson(res, 400, { success: false, error: 'event_id et field_id requis' });
        if (!assertEventModulePermission(actor, res, 'custom_fields', 'create')) return;
        if (!assertEventOwnership(actor, res, eventId)) return;
        const dup = eventService.duplicateCustomField(eventId, fieldId);
        return sendJson(res, 200, { success: true, data: dup, message: 'Question dupliquée avec succès' });
      }

      if (action === 'reorder_custom_fields' && method === 'POST') {
        const eventId = Number(parsed.fields?.event_id || 0);
        const orderedIds = parsed.fields?.ordered_ids || [];
        if (!eventId) return sendJson(res, 400, { success: false, error: 'event_id requis' });
        if (!assertEventModulePermission(actor, res, 'custom_fields', 'edit')) return;
        if (!assertEventOwnership(actor, res, eventId)) return;
        eventService.reorderCustomFields(eventId, orderedIds);
        return sendJson(res, 200, { success: true, message: 'Ordre mis à jour' });
      }

      // --- INSCRITS & CRM (MODULE: attendees_crm) ---
      if (action === 'get_attendees') {
        const eventId = urlObj.searchParams.get('event_id') ? Number(urlObj.searchParams.get('event_id')) : undefined;
        if (!assertEventModulePermission(actor, res, 'attendees_crm', 'view')) return;
        if (eventId) {
          if (!assertEventOwnership(actor, res, eventId)) return;
          const attendees = eventService.getAttendees(eventId);
          return sendJson(res, 200, { success: true, data: attendees });
        }
        // Sans event_id : MDIV voit tous les inscrits, Business uniquement ceux de ses événements
        if (actor.accountType === 'business_user') {
          const ownEventIds = new Set(
            (db.events || [])
              .filter((e: any) => Number(e.organization_id || 1) === Number(actor.organizationId))
              .map((e: any) => Number(e.id))
          );
          const attendees = eventService.getAttendees().filter((a: any) => ownEventIds.has(Number(a.event_id)));
          return sendJson(res, 200, { success: true, data: attendees });
        }
        return sendJson(res, 200, { success: true, data: eventService.getAttendees() });
      }

      if (action === 'export_attendees') {
        const eventId = Number(urlObj.searchParams.get('event_id') || parsed.fields?.event_id || 0);
        if (!eventId) return sendJson(res, 400, { success: false, error: 'event_id requis' });
        if (!assertEventModulePermission(actor, res, 'attendees_crm', 'export')) return;
        if (!assertEventOwnership(actor, res, eventId)) return;
        const attendees = eventService.getAttendees(eventId);
        organizationService.logAudit({
          actor_type: actor.accountType,
          actor_id: actor.actorId,
          actor_email: actor.email,
          organization_id: actor.organizationId,
          action: 'EXPORT_ATTENDEES',
          resource_type: 'event_attendees',
          resource_id: eventId,
          details: { count: attendees.length },
        });
        return sendJson(res, 200, { success: true, data: attendees });
      }

      if (action === 'delete_attendee' && method === 'POST') {
        const attendeeId = Number(parsed.fields?.attendee_id || parsed.fields?.id || urlObj.searchParams.get('id') || 0);
        if (!attendeeId) return sendJson(res, 400, { success: false, error: 'attendee_id requis' });
        const att = (db.event_attendees || []).find((a: any) => Number(a.id) === attendeeId);
        if (!att) return sendJson(res, 404, { success: false, error: 'Participant introuvable.' });
        if (!assertEventModulePermission(actor, res, 'attendees_crm', 'delete')) return;
        if (!assertEventOwnership(actor, res, Number(att.event_id))) return;
        eventService.deleteAttendee(attendeeId);
        organizationService.logAudit({
          actor_type: actor.accountType,
          actor_id: actor.actorId,
          actor_email: actor.email,
          organization_id: actor.organizationId,
          action: 'DELETE_ATTENDEE',
          resource_type: 'event_attendee',
          resource_id: attendeeId,
          details: { event_id: att.event_id },
        });
        return sendJson(res, 200, { success: true, message: 'Inscription supprimée avec succès' });
      }

      if (action === 'check_in' && method === 'POST') {
        const ticketCode = String(parsed.fields?.ticket_code || '').trim();
        const checkedInBy = parsed.fields?.checked_in_by || actor.email;
        if (!ticketCode) return sendJson(res, 400, { success: false, error: 'ticket_code requis' });
        const att = (db.event_attendees || []).find((a: any) => a.ticket_code === ticketCode);
        if (!att) return sendJson(res, 404, { success: false, error: 'Billet introuvable.' });
        if (!assertEventModulePermission(actor, res, 'attendees_crm', 'edit')) return;
        if (!assertEventOwnership(actor, res, Number(att.event_id))) return;
        const result = eventService.checkInAttendee(ticketCode, checkedInBy);
        return sendJson(res, 200, {
          success: true,
          data: result.attendee,
          already_checked_in: result.already_checked_in,
          message: result.already_checked_in
            ? `Participant déjà émargé (${result.attendee.first_name} ${result.attendee.last_name})`
            : `Émargement validé avec succès pour ${result.attendee.first_name} ${result.attendee.last_name}`,
        });
      }

      // --- PITCHS ENTREPRISES (MODULE: pitches) ---
      if (action === 'get_pitches') {
        const eventId = Number(urlObj.searchParams.get('event_id') || parsed.fields?.event_id || 0);
        if (!eventId) return sendJson(res, 400, { success: false, error: 'event_id requis' });
        if (!assertEventModulePermission(actor, res, 'pitches', 'view')) return;
        if (!assertEventOwnership(actor, res, eventId)) return;
        const status = urlObj.searchParams.get('status') || parsed.fields?.status;
        const pitches = eventService.getPitches(eventId, status);
        return sendJson(res, 200, { success: true, data: pitches });
      }

      if (action === 'moderate_pitch' && method === 'POST') {
        const pitchId = Number(parsed.fields?.pitch_id || parsed.fields?.id || 0);
        const status = parsed.fields?.status;
        if (!pitchId || !status) return sendJson(res, 400, { success: false, error: 'pitch_id et status requis' });
        const pitchRow = (db.event_pitches || []).find((p: any) => Number(p.id) === pitchId);
        if (!pitchRow) return sendJson(res, 404, { success: false, error: 'Pitch introuvable.' });
        if (!assertEventModulePermission(actor, res, 'pitches', 'edit')) return;
        if (!assertEventOwnership(actor, res, Number(pitchRow.event_id))) return;
        const pitch = eventService.moderatePitch(pitchId, status, parsed.fields);
        return sendJson(res, 200, { success: true, data: pitch, message: `Pitch ${status === 'approved' ? 'validé' : 'refusé'}.` });
      }

      if (action === 'reorder_pitches' && method === 'POST') {
        const eventId = Number(parsed.fields?.event_id || 0);
        const orderedIds = parsed.fields?.ordered_ids;
        if (!eventId || !Array.isArray(orderedIds)) return sendJson(res, 400, { success: false, error: 'event_id et ordered_ids requis' });
        if (!assertEventModulePermission(actor, res, 'pitches', 'edit')) return;
        if (!assertEventOwnership(actor, res, eventId)) return;
        eventService.reorderPitches(eventId, orderedIds);
        return sendJson(res, 200, { success: true });
      }

      // --- RENDEZ-VOUS B2B (MODULE: b2b_meetings) ---
      if (action === 'create_meeting_slot' && method === 'POST') {
        const eventId = Number(parsed.fields?.event_id || 0);
        if (!eventId) return sendJson(res, 400, { success: false, error: 'event_id requis' });
        if (!assertEventModulePermission(actor, res, 'b2b_meetings', 'create')) return;
        if (!assertEventOwnership(actor, res, eventId)) return;
        const slot = eventService.createMeetingSlot(parsed.fields);
        return sendJson(res, 200, { success: true, data: slot });
      }

      if (action === 'delete_meeting_slot' && method === 'POST') {
        const slotId = Number(parsed.fields?.slot_id || parsed.fields?.id || urlObj.searchParams.get('id') || 0);
        if (!slotId) return sendJson(res, 400, { success: false, error: 'slot_id requis' });
        const slot = (db.event_meeting_slots || []).find((s: any) => Number(s.id) === slotId);
        if (!slot) return sendJson(res, 404, { success: false, error: 'Créneau introuvable.' });
        if (!assertEventModulePermission(actor, res, 'b2b_meetings', 'delete')) return;
        if (!assertEventOwnership(actor, res, Number(slot.event_id))) return;
        eventService.deleteMeetingSlot(slotId);
        return sendJson(res, 200, { success: true });
      }

      if (action === 'cancel_meeting' && method === 'POST') {
        const bookingId = Number(parsed.fields?.booking_id || parsed.fields?.id || 0);
        if (!bookingId) return sendJson(res, 400, { success: false, error: 'booking_id requis' });
        const booking = (db.event_meeting_bookings || []).find((b: any) => Number(b.id) === bookingId);
        if (!booking) return sendJson(res, 404, { success: false, error: 'Réservation introuvable.' });
        if (!assertEventModulePermission(actor, res, 'b2b_meetings', 'edit')) return;
        if (!assertEventOwnership(actor, res, Number(booking.event_id))) return;
        const result = eventService.cancelMeeting(bookingId, parsed.fields?.reason || '');
        return sendJson(res, 200, { success: true, data: result, message: 'Rendez-vous annulé et créneau libéré.' });
      }

      if (action === 'get_meeting_bookings') {
        const eventId = Number(urlObj.searchParams.get('event_id') || parsed.fields?.event_id || 0);
        if (!eventId) return sendJson(res, 400, { success: false, error: 'event_id requis' });
        if (!assertEventModulePermission(actor, res, 'b2b_meetings', 'view')) return;
        if (!assertEventOwnership(actor, res, eventId)) return;
        const bookings = eventService.getMeetingBookings(eventId);
        return sendJson(res, 200, { success: true, data: bookings });
      }

      // --- TOMBOLAS (MODULE: tombola) ---
      if (action === 'get_tombola_config' || action === 'get_tombola_prizes' || action === 'get_tombola_history') {
        const eventId = Number(urlObj.searchParams.get('event_id') || parsed.fields?.event_id || 0);
        if (!eventId) return sendJson(res, 400, { success: false, error: 'event_id requis' });
        if (!assertEventModulePermission(actor, res, 'tombola', 'view')) return;
        if (!assertEventOwnership(actor, res, eventId)) return;
        const prizes = eventService.getTombolaPrizes(eventId);
        const history = eventService.getTombolaHistory(eventId);
        if (action === 'get_tombola_history') {
          return sendJson(res, 200, { success: true, data: history });
        }
        return sendJson(res, 200, { success: true, data: { prizes, draws: history.draws } });
      }

      if (action === 'save_tombola_prize' && method === 'POST') {
        const eventId = Number(parsed.fields?.event_id || 0);
        if (!eventId) return sendJson(res, 400, { success: false, error: 'event_id requis' });
        const permAction = parsed.fields?.id ? 'edit' : 'create';
        if (!assertEventModulePermission(actor, res, 'tombola', permAction)) return;
        if (!assertEventOwnership(actor, res, eventId)) return;
        const prize = eventService.saveTombolaPrize(eventId, parsed.fields);
        return sendJson(res, 200, { success: true, data: prize, prize });
      }

      if (action === 'delete_tombola_prize' && method === 'POST') {
        const prizeId = Number(parsed.fields?.prize_id || parsed.fields?.id || urlObj.searchParams.get('id') || 0);
        if (!prizeId) return sendJson(res, 400, { success: false, error: 'prize_id requis' });
        const prize = (db.event_tombola_prizes || []).find((p: any) => Number(p.id) === prizeId);
        if (!prize) return sendJson(res, 404, { success: false, error: 'Lot introuvable.' });
        if (!assertEventModulePermission(actor, res, 'tombola', 'delete')) return;
        if (!assertEventOwnership(actor, res, Number(prize.event_id))) return;
        eventService.deleteTombolaPrize(prizeId);
        return sendJson(res, 200, { success: true, message: 'Lot supprimé avec succès' });
      }

      if (action === 'toggle_tombola_prize_status' && method === 'POST') {
        const prizeId = Number(parsed.fields?.prize_id || parsed.fields?.id || 0);
        if (!prizeId) return sendJson(res, 400, { success: false, error: 'prize_id requis' });
        const prize = (db.event_tombola_prizes || []).find((p: any) => Number(p.id) === prizeId);
        if (!prize) return sendJson(res, 404, { success: false, error: 'Lot introuvable.' });
        if (!assertEventModulePermission(actor, res, 'tombola', 'edit')) return;
        if (!assertEventOwnership(actor, res, Number(prize.event_id))) return;
        const newStatus = eventService.toggleTombolaPrizeStatus(prizeId, parsed.fields?.is_active);
        return sendJson(res, 200, { success: true, is_active: newStatus ? 1 : 0 });
      }

      if (action === 'reorder_tombola_prizes' && method === 'POST') {
        const eventId = Number(parsed.fields?.event_id || 0);
        if (!assertEventModulePermission(actor, res, 'tombola', 'edit')) return;
        if (eventId && !assertEventOwnership(actor, res, eventId)) return;
        eventService.reorderTombolaPrizes(parsed.fields?.prizes);
        return sendJson(res, 200, { success: true, message: 'Ordre mis à jour' });
      }

      if ((action === 'execute_tombola_draw' || action === 'draw_tombola') && method === 'POST') {
        const eventId = Number(parsed.fields?.event_id || 0);
        const prizeId = Number(parsed.fields?.prize_id || 0);
        if (!eventId || !prizeId) return sendJson(res, 400, { success: false, error: 'event_id et prize_id requis' });
        if (!assertEventModulePermission(actor, res, 'tombola', 'edit')) return;
        if (!assertEventOwnership(actor, res, eventId)) return;
        const result = eventService.executeTombolaDraw(eventId, prizeId, parsed.fields?.rules);
        return sendJson(res, 200, { success: true, ...result, data: result.draw, message: 'Gagnant tiré au sort avec succès !' });
      }

      if (action === 'reset_tombola_draws' && method === 'POST') {
        const eventId = Number(parsed.fields?.event_id || 0);
        if (!eventId) return sendJson(res, 400, { success: false, error: 'event_id requis' });
        if (!assertEventModulePermission(actor, res, 'tombola', 'delete')) return;
        if (!assertEventOwnership(actor, res, eventId)) return;
        eventService.resetTombolaDraws(eventId);
        return sendJson(res, 200, { success: true, message: 'Tirages réinitialisés avec succès.' });
      }

      // --- RÉGIE LIVE (MODULE: live_regie) ---
      if (action === 'update_live_state' && method === 'POST') {
        const eventId = Number(parsed.fields?.event_id || urlObj.searchParams.get('event_id') || 0);
        if (!eventId) return sendJson(res, 400, { success: false, error: 'event_id requis' });
        if (!assertEventModulePermission(actor, res, 'live_regie', 'edit')) return;
        if (!assertEventOwnership(actor, res, eventId)) return;
        const updated = eventService.updateLiveState(eventId, parsed.fields);
        return sendJson(res, 200, { success: true, data: updated, message: 'État de la régie LIVE synchronisé.' });
      }

      return sendJson(res, 400, { success: false, error: `Action event_engine non supportée : ${action}` });
    } catch (err) {
      return handleHttpError(res, err);
    }
  }
}

export const eventController = new EventController();
