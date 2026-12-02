// src/test/security-rbac-isolation.test.ts
// Suite de tests d'intégration backend complète : Auth, RBAC granulaire (8 scénarios),
// Isolation stricte 3x3 (MDIV / ABC / XYZ), Inscriptions & Hero CMS

import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { EventEmitter } from 'events';
import fs from 'fs';
import path from 'path';
import { dispatchDevApi } from '../../server/app';
import { getDb, saveDb } from '../../server/database/db-connection';
import { signJwt } from '../../server/shared/utils/crypto.utils';
import { createEmptyPermissionsMatrix } from '../types/organization';

const DEV_DB_PATH = path.resolve(process.cwd(), 'dev_db.json');
let originalDbBackup = '';

async function callApi(
  urlPath: string,
  options: { method?: string; body?: any; token?: string; cookie?: string } = {}
): Promise<{ status: number; body: any; headers: Record<string, any> }> {
  const method = (options.method || 'GET').toUpperCase();
  const rawBody = options.body !== undefined ? JSON.stringify(options.body) : '';

  const req: any = new EventEmitter();
  req.url = urlPath;
  req.method = method;
  req.headers = {
    'content-type': 'application/json',
    ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
    ...(options.cookie ? { cookie: options.cookie } : {}),
  };

  let statusCode = 200;
  const resHeaders: Record<string, any> = {};
  let responseText = '';

  const res: any = {
    get statusCode() {
      return statusCode;
    },
    set statusCode(val: number) {
      statusCode = val;
    },
    headersSent: false,
    setHeader(name: string, val: any) {
      resHeaders[name.toLowerCase()] = val;
    },
    end(chunk?: any) {
      if (chunk) responseText += chunk.toString();
      this.headersSent = true;
    },
  };

  const dispatchPromise = dispatchDevApi(req, res);

  // Émettre le corps HTTP sur le tick suivant
  setImmediate(() => {
    if (rawBody) {
      req.emit('data', Buffer.from(rawBody, 'utf8'));
    }
    req.emit('end');
  });

  await dispatchPromise;

  let parsedBody: any = responseText;
  try {
    parsedBody = JSON.parse(responseText);
  } catch {
    // garder texte brut
  }
  return { status: statusCode, body: parsedBody, headers: resHeaders };
}

describe('MDIV Multi-Organisations — Sécurité, RBAC, Isolation 3x3, Inscriptions & Hero CMS', () => {
  let adminToken = '';
  let orgAbcId = 0;
  let orgXyzId = 0;
  let abcToken = '';
  let xyzToken = '';
  let abcUserId = 0;
  let eventA_MdivId = 0;
  let eventB_AbcId = 0;
  let eventC_XyzId = 0;
  let attendeeBId = 0;
  let attendeeCId = 0;

  beforeAll(async () => {
    // Sauvegarde exacte de dev_db.json pour restauration propre en fin de suite
    if (fs.existsSync(DEV_DB_PATH)) {
      originalDbBackup = fs.readFileSync(DEV_DB_PATH, 'utf8');
    }

    // 1. Connexion Admin MDIV
    const loginRes = await callApi('/api-auth.php?action=login', {
      method: 'POST',
      body: { username: 'champion', password: 'Champion2018#' },
    });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.success).toBe(true);
    adminToken = loginRes.body.token;
    expect(adminToken).toBeTruthy();

    // 2. Création Organisation ABC avec droits Événements + modules complets pour setup
    const permsAbc = createEmptyPermissionsMatrix();
    permsAbc.general.events = { can_view: true, can_create: true, can_edit: true, can_delete: true, can_export: true };
    permsAbc.event_modules.catalog = { can_view: true, can_create: true, can_edit: true, can_delete: false, can_export: false };
    permsAbc.event_modules.custom_fields = { can_view: true, can_create: true, can_edit: true, can_delete: true, can_export: false };
    permsAbc.event_modules.attendees_crm = { can_view: true, can_create: true, can_edit: true, can_delete: true, can_export: true };

    const createAbc = await callApi('/api/organizations.php?action=create', {
      method: 'POST',
      token: adminToken,
      body: {
        name: 'Organisation ABC Test',
        org_type: 'Cabinet Conseil',
        email: 'contact@abc-test.fr',
        contact_name: 'Alice Martin',
        country: 'France',
        initial_user: {
          first_name: 'Alice',
          last_name: 'Martin',
          email: 'alice@abc-test.fr',
          password: 'AbcPassword2026!',
        },
        permissions: permsAbc,
      },
    });
    expect(createAbc.status).toBe(201);
    orgAbcId = createAbc.body.data.id;
    abcUserId = createAbc.body.data.users[0].id;

    // 3. Création Organisation XYZ avec droits Événements
    const permsXyz = createEmptyPermissionsMatrix();
    permsXyz.general.events = { can_view: true, can_create: true, can_edit: true, can_delete: true, can_export: true };
    permsXyz.event_modules.attendees_crm = { can_view: true, can_create: true, can_edit: true, can_delete: true, can_export: true };
    permsXyz.event_modules.custom_fields = { can_view: true, can_create: true, can_edit: true, can_delete: true, can_export: false };

    const createXyz = await callApi('/api/organizations.php?action=create', {
      method: 'POST',
      token: adminToken,
      body: {
        name: 'Organisation XYZ Test',
        org_type: 'Association',
        email: 'contact@xyz-test.fr',
        contact_name: 'Xavier Dupont',
        country: 'Suisse',
        initial_user: {
          first_name: 'Xavier',
          last_name: 'Dupont',
          email: 'xavier@xyz-test.fr',
          password: 'XyzPassword2026!',
        },
        permissions: permsXyz,
      },
    });
    expect(createXyz.status).toBe(201);
    orgXyzId = createXyz.body.data.id;

    // Connexions Business ABC et XYZ
    const loginAbc = await callApi('/api/business_auth.php?action=login', {
      method: 'POST',
      body: { email: 'alice@abc-test.fr', password: 'AbcPassword2026!' },
    });
    expect(loginAbc.status).toBe(200);
    abcToken = loginAbc.body.token;

    const loginXyz = await callApi('/api/business_auth.php?action=login', {
      method: 'POST',
      body: { email: 'xavier@xyz-test.fr', password: 'XyzPassword2026!' },
    });
    expect(loginXyz.status).toBe(200);
    xyzToken = loginXyz.body.token;

    // 4. Création des 3 événements d'isolation : A (MDIV), B (ABC), C (XYZ)
    const evA = await callApi('/api-admin.php?action=add_event', {
      method: 'POST',
      token: adminToken,
      body: {
        title: 'Événement A - MDIV Central',
        date: '2026-12-20T18:00:00',
        location: 'Paris',
        type: 'Événement',
        organization_id: 1,
        max_attendees: 2,
        publication_status: 'published',
      },
    });
    expect(evA.status).toBe(200);
    eventA_MdivId = evA.body.id;

    const evB = await callApi('/api/business.php?action=create_event', {
      method: 'POST',
      token: abcToken,
      body: {
        title: 'Événement B - ABC Privé',
        date: '2026-12-22T18:00:00',
        location: 'Lyon',
        type: 'Événement',
        max_attendees: 50,
      },
    });
    expect(evB.status).toBe(201);
    eventB_AbcId = evB.body.id;
    // Un événement créé par Business démarre en draft/pending_review, jamais auto-publié
    expect(evB.body.event.publication_status).toBe('draft');
    expect(evB.body.event.organization_id).toBe(orgAbcId);

    const evC = await callApi('/api/business.php?action=create_event', {
      method: 'POST',
      token: xyzToken,
      body: {
        title: 'Événement C - XYZ Sommet',
        date: '2026-12-24T18:00:00',
        location: 'Genève',
        type: 'Événement',
        max_attendees: 30,
      },
    });
    expect(evC.status).toBe(201);
    eventC_XyzId = evC.body.id;

    // Publication de B et C par MDIV Admin pour tester les inscriptions publiques & CRM
    await callApi('/api-admin.php?action=update_publication_status', {
      method: 'POST',
      token: adminToken,
      body: { id: eventB_AbcId, publication_status: 'published' },
    });
    await callApi('/api-admin.php?action=update_publication_status', {
      method: 'POST',
      token: adminToken,
      body: { id: eventC_XyzId, publication_status: 'published' },
    });

    // Inscription d'un participant sur B et d'un participant sur C
    const regB = await callApi('/api/event_engine.php?action=register', {
      method: 'POST',
      body: {
        event_id: eventB_AbcId,
        first_name: 'Bob',
        last_name: 'ClientB',
        email: 'bob.b@example.com',
        gdpr_consent: true,
      },
    });
    expect(regB.status).toBe(200);
    attendeeBId = regB.body.attendee.id;

    const regC = await callApi('/api/event_engine.php?action=register', {
      method: 'POST',
      body: {
        event_id: eventC_XyzId,
        first_name: 'Claire',
        last_name: 'ClientC',
        email: 'claire.c@example.com',
        gdpr_consent: true,
      },
    });
    expect(regC.status).toBe(200);
    attendeeCId = regC.body.attendee.id;
  });

  afterAll(() => {
    // Restauration complète de dev_db.json à son état initial
    if (originalDbBackup) {
      fs.writeFileSync(DEV_DB_PATH, originalDbBackup, 'utf8');
      // Recharger cache mémoire
      const db = getDb();
      const restored = JSON.parse(originalDbBackup);
      for (const k of Object.keys(db)) delete db[k];
      Object.assign(db, restored);
      saveDb();
    }
  });

  // ─── 12.1 TESTS D'AUTHENTIFICATION ────────────────────────────────────────
  describe('12.1 Authentification & Cloisonnement Admin vs Business', () => {
    it('rejette un mot de passe Admin incorrect (401)', async () => {
      const res = await callApi('/api-auth.php?action=login', {
        method: 'POST',
        body: { username: 'champion', password: 'WrongPassword!' },
      });
      expect(res.status).toBe(401);
    });

    it('rejette un mot de passe Business incorrect (401)', async () => {
      const res = await callApi('/api/business_auth.php?action=login', {
        method: 'POST',
        body: { email: 'alice@abc-test.fr', password: 'BadPassword!' },
      });
      expect(res.status).toBe(401);
    });

    it('rejette un jeton expiré ou falsifié (401)', async () => {
      const expired = signJwt(
        { account_type: 'business', user_id: abcUserId, organization_id: orgAbcId, role: 'ORG_ADMIN' },
        -10
      );
      const res = await callApi('/api/business.php?action=dashboard', { token: expired });
      expect(res.status).toBe(401);

      const forged = await callApi('/api/business.php?action=dashboard', { token: 'invalid.jwt.token' });
      expect(forged.status).toBe(401);
    });

    it('interdit strictement à un compte Business d’accéder aux API Admin (403)', async () => {
      const r1 = await callApi('/api-admin.php?action=events', { token: abcToken });
      expect(r1.status).toBe(403);

      const r2 = await callApi('/api/organizations.php?action=list', { token: abcToken });
      expect(r2.status).toBe(403);

      const r3 = await callApi('/api/hero_media.php?action=list_admin', { token: abcToken });
      expect(r3.status).toBe(403);
    });

    it('bloque immédiatement un compte ou une organisation suspendu(e) sans supprimer ses données', async () => {
      // Suspension d'ABC par MDIV
      const susp = await callApi('/api/organizations.php?action=toggle_status', {
        method: 'POST',
        token: adminToken,
        body: { id: orgAbcId, status: 'suspended' },
      });
      expect(susp.status).toBe(200);

      // Le token déjà émis est bloqué IMMÉDIATEMENT côté serveur
      const blocked = await callApi('/api/business.php?action=dashboard', { token: abcToken });
      expect(blocked.status).toBe(403);
      expect(blocked.body.code).toBe('ORGANIZATION_SUSPENDED');

      // Login aussi bloqué
      const loginBlocked = await callApi('/api/business_auth.php?action=login', {
        method: 'POST',
        body: { email: 'alice@abc-test.fr', password: 'AbcPassword2026!' },
      });
      expect(loginBlocked.status).toBe(403);

      // Les événements d'ABC sont toujours présents en BDD (non supprimés !)
      const orgEvents = await callApi(`/api/organizations.php?action=org_events&organization_id=${orgAbcId}`, {
        token: adminToken,
      });
      expect(orgEvents.body.data.upcoming.some((e: any) => e.id === eventB_AbcId)).toBe(true);

      // Réactivation d'ABC
      await callApi('/api/organizations.php?action=toggle_status', {
        method: 'POST',
        token: adminToken,
        body: { id: orgAbcId, status: 'active' },
      });
      const restored = await callApi('/api/business.php?action=dashboard', { token: abcToken });
      expect(restored.status).toBe(200);
    });
  });

  // ─── 12.3 TESTS D'ISOLATION STRICTE 3x3 ───────────────────────────────────
  describe('12.3 Matrice d’isolation stricte 3x3 (MDIV / ABC / XYZ)', () => {
    it('Admin MDIV accède aux événements A, B et C ; ABC uniquement B ; XYZ uniquement C', async () => {
      // Admin MDIV voit A, B et C
      const adminList = await callApi('/api-admin.php?action=events', { token: adminToken });
      const adminIds = [...adminList.body.data.upcoming, ...adminList.body.data.past].map((e: any) => e.id);
      expect(adminIds).toContain(eventA_MdivId);
      expect(adminIds).toContain(eventB_AbcId);
      expect(adminIds).toContain(eventC_XyzId);

      // ABC voit uniquement B
      const abcList = await callApi('/api/business.php?action=events', { token: abcToken });
      const abcIds = [...abcList.body.data.upcoming, ...abcList.body.data.past].map((e: any) => e.id);
      expect(abcIds).toContain(eventB_AbcId);
      expect(abcIds).not.toContain(eventA_MdivId);
      expect(abcIds).not.toContain(eventC_XyzId);

      // XYZ voit uniquement C
      const xyzList = await callApi('/api/business.php?action=events', { token: xyzToken });
      const xyzIds = [...xyzList.body.data.upcoming, ...xyzList.body.data.past].map((e: any) => e.id);
      expect(xyzIds).toContain(eventC_XyzId);
      expect(xyzIds).not.toContain(eventA_MdivId);
      expect(xyzIds).not.toContain(eventB_AbcId);
    });

    it('bloque toute tentative inter-organisations sur modification, suppression, inscrits, exports et spoofing organization_id', async () => {
      // ABC tente de consulter les inscrits de A (MDIV) et C (XYZ) -> 403
      expect((await callApi(`/api/event_engine.php?action=get_attendees&event_id=${eventA_MdivId}`, { token: abcToken })).status).toBe(403);
      expect((await callApi(`/api/event_engine.php?action=get_attendees&event_id=${eventC_XyzId}`, { token: abcToken })).status).toBe(403);
      // ABC consulte ses propres inscrits de B -> 200
      expect((await callApi(`/api/event_engine.php?action=get_attendees&event_id=${eventB_AbcId}`, { token: abcToken })).status).toBe(200);

      // ABC tente d'exporter les inscrits de C -> 403
      expect((await callApi(`/api/event_engine.php?action=export_attendees&event_id=${eventC_XyzId}`, { token: abcToken })).status).toBe(403);

      // ABC tente de supprimer un participant de C par son ID direct (IDOR) -> 403
      expect(
        (await callApi('/api/event_engine.php?action=delete_attendee', {
          method: 'POST',
          token: abcToken,
          body: { attendee_id: attendeeCId },
        })).status
      ).toBe(403);

      // XYZ tente de modifier ou supprimer l'événement B (ABC) -> 403
      expect(
        (await callApi('/api/business.php?action=update_event', {
          method: 'POST',
          token: xyzToken,
          body: { id: eventB_AbcId, title: 'Hacked' },
        })).status
      ).toBe(403);
      expect(
        (await callApi('/api/business.php?action=delete_event', {
          method: 'POST',
          token: xyzToken,
          body: { id: eventB_AbcId },
        })).status
      ).toBe(403);

      // ABC tente de transférer son événement B vers l'organisation XYZ -> 403
      expect(
        (await callApi('/api/business.php?action=update_event', {
          method: 'POST',
          token: abcToken,
          body: { id: eventB_AbcId, organization_id: orgXyzId, title: 'Spoofed Owner' },
        })).status
      ).toBe(403);
    });
  });

  // ─── 12.2 TESTS DES PERMISSIONS GRANULAIRES (8 SCÉNARIOS) ─────────────────
  describe('12.2 Permissions granulaires côté serveur', () => {
    it('applique immédiatement chaque matrice de permissions et bloque toute auto-élévation', async () => {
      // 1. Business tente de modifier ses propres permissions -> 403
      const selfElevate1 = await callApi('/api/organizations.php?action=save_permissions', {
        method: 'POST',
        token: abcToken,
        body: { organization_id: orgAbcId, permissions: createEmptyPermissionsMatrix() },
      });
      expect(selfElevate1.status).toBe(403);

      const selfElevate2 = await callApi('/api/business.php?action=organization', {
        method: 'POST',
        token: abcToken,
        body: { permissions: createEmptyPermissionsMatrix() },
      });
      expect(selfElevate2.status).toBe(403);

      // 2. Business sans droit Événements -> 403
      await callApi('/api/organizations.php?action=save_permissions', {
        method: 'POST',
        token: adminToken,
        body: { organization_id: orgAbcId, permissions: createEmptyPermissionsMatrix() },
      });
      expect((await callApi('/api/business.php?action=events', { token: abcToken })).status).toBe(403);

      // 3. Business avec Catalogue uniquement (pas CRM, pas LIVE)
      const catOnly = createEmptyPermissionsMatrix();
      catOnly.general.events = { can_view: true, can_create: false, can_edit: false, can_delete: false, can_export: false };
      catOnly.event_modules.catalog = { can_view: true, can_create: false, can_edit: true, can_delete: false, can_export: false };
      await callApi('/api/organizations.php?action=save_permissions', {
        method: 'POST',
        token: adminToken,
        body: { organization_id: orgAbcId, permissions: catOnly },
      });
      expect((await callApi('/api/business.php?action=events', { token: abcToken })).status).toBe(200);
      expect((await callApi('/api/event_engine.php?action=update_features', { method: 'POST', token: abcToken, body: { event_id: eventB_AbcId, features_config: {} } })).status).toBe(200);
      expect((await callApi(`/api/event_engine.php?action=get_attendees&event_id=${eventB_AbcId}`, { token: abcToken })).status).toBe(403);
      expect((await callApi('/api/event_engine.php?action=update_live_state', { method: 'POST', token: abcToken, body: { event_id: eventB_AbcId, current_scene: 'welcome' } })).status).toBe(403);

      // 4. Business avec CRM consultation uniquement (sans suppression ni exportation)
      const crmViewOnly = createEmptyPermissionsMatrix();
      crmViewOnly.general.events = { can_view: true, can_create: false, can_edit: false, can_delete: false, can_export: false };
      crmViewOnly.event_modules.attendees_crm = { can_view: true, can_create: false, can_edit: false, can_delete: false, can_export: false };
      await callApi('/api/organizations.php?action=save_permissions', {
        method: 'POST',
        token: adminToken,
        body: { organization_id: orgAbcId, permissions: crmViewOnly },
      });
      expect((await callApi(`/api/event_engine.php?action=get_attendees&event_id=${eventB_AbcId}`, { token: abcToken })).status).toBe(200);
      expect((await callApi(`/api/event_engine.php?action=export_attendees&event_id=${eventB_AbcId}`, { token: abcToken })).status).toBe(403);
      expect((await callApi('/api/event_engine.php?action=delete_attendee', { method: 'POST', token: abcToken, body: { attendee_id: attendeeBId } })).status).toBe(403);
      expect((await callApi('/api/business.php?action=delete_event', { method: 'POST', token: abcToken, body: { id: eventB_AbcId } })).status).toBe(403);
    });
  });

  // ─── 12.4 TESTS DES INSCRIPTIONS & COMPTEUR RÉEL ──────────────────────────
  describe('12.4 Inscriptions, doublons, capacités & compteur temps réel', () => {
    it('valide les règles d’inscription : valide, invalide, doublon, complet, fermeture & compteur sans PII', async () => {
      // Inscription invalide (email mauvais) -> 400
      const invalid = await callApi('/api/event_engine.php?action=register', {
        method: 'POST',
        body: { event_id: eventA_MdivId, first_name: 'Jean', last_name: 'Test', email: 'not-an-email', gdpr_consent: true },
      });
      expect(invalid.status).toBe(400);

      // Inscription #1 valide sur Event A (max_attendees = 2)
      const r1 = await callApi('/api/event_engine.php?action=register', {
        method: 'POST',
        body: { event_id: eventA_MdivId, first_name: 'Jean', last_name: 'Un', email: 'jean1@test.fr', gdpr_consent: true },
      });
      expect(r1.status).toBe(200);

      // Doublon même email -> 409
      const dup = await callApi('/api/event_engine.php?action=register', {
        method: 'POST',
        body: { event_id: eventA_MdivId, first_name: 'Jean', last_name: 'Un', email: 'JEAN1@test.fr', gdpr_consent: true },
      });
      expect(dup.status).toBe(409);

      // Inscription #2 valide -> jauge atteinte (2/2)
      const r2 = await callApi('/api/event_engine.php?action=register', {
        method: 'POST',
        body: { event_id: eventA_MdivId, first_name: 'Marie', last_name: 'Deux', email: 'marie2@test.fr', gdpr_consent: true },
      });
      expect(r2.status).toBe(200);

      // Vérifier compteur public (aucune PII exposée, 0 places restantes, is_full = true)
      const stats = await callApi(`/api-public.php?action=event_stats&event_id=${eventA_MdivId}`);
      expect(stats.status).toBe(200);
      expect(stats.body.data.attendees_count).toBe(2);
      expect(stats.body.data.remaining_seats).toBe(0);
      expect(stats.body.data.is_full).toBe(true);
      expect(stats.body.data.attendees).toBeUndefined();

      // Inscription #3 -> refusée car complet (409)
      const r3 = await callApi('/api/event_engine.php?action=register', {
        method: 'POST',
        body: { event_id: eventA_MdivId, first_name: 'Paul', last_name: 'Trois', email: 'paul3@test.fr', gdpr_consent: true },
      });
      expect(r3.status).toBe(409);

      // Fermeture des inscriptions -> refusée (400)
      await callApi('/api-admin.php?action=edit_event', {
        method: 'POST',
        token: adminToken,
        body: { id: eventA_MdivId, max_attendees: 10, is_registration_open: 0 },
      });
      const closed = await callApi('/api/event_engine.php?action=register', {
        method: 'POST',
        body: { event_id: eventA_MdivId, first_name: 'Paul', last_name: 'Trois', email: 'paul3@test.fr', gdpr_consent: true },
      });
      expect(closed.status).toBe(400);
    });
  });

  // ─── 12.5 TESTS HERO CMS DYNAMIQUE ────────────────────────────────────────
  describe('12.5 Diaporama Hero CMS dynamique', () => {
    it('gère activation, désactivation immédiate, réordonnancement et restriction MDIV Admin', async () => {
      // Ajout image 1 + vidéo 2 par Admin MDIV
      const s1 = await callApi('/api/hero_media.php?action=save_slide', {
        method: 'POST',
        token: adminToken,
        body: { media_url: '/assets/original/hero-club.jpg', media_type: 'image', event_id: eventA_MdivId, source_type: 'event', alt_text: 'Slide 1', is_active: true },
      });
      expect(s1.status).toBe(200);

      const s2 = await callApi('/api/hero_media.php?action=save_slide', {
        method: 'POST',
        token: adminToken,
        body: { media_url: '/assets/videos/Hotel.mp4', media_type: 'video', event_id: eventA_MdivId, source_type: 'sejour', alt_text: 'Vidéo 2', is_active: true },
      });
      expect(s2.status).toBe(200);

      // Vérifier liste publique : 2 médias
      const pub1 = await callApi('/api/hero_media.php?action=list_public');
      expect(pub1.body.data.length).toBe(2);

      // Réordonnancement (vidéo en premier)
      await callApi('/api/hero_media.php?action=reorder_slides', {
        method: 'POST',
        token: adminToken,
        body: { ordered_ids: [s2.body.data.id, s1.body.data.id] },
      });
      const pubReordered = await callApi('/api/hero_media.php?action=list_public');
      expect(pubReordered.body.data[0].id).toBe(s2.body.data.id);

      // Désactivation du slide 1 -> ne doit JAMAIS réapparaître en public
      await callApi('/api/hero_media.php?action=toggle_gallery_media', {
        method: 'POST',
        token: adminToken,
        body: { media_url: '/assets/original/hero-club.jpg', is_active: false },
      });
      const pubAfterToggle = await callApi('/api/hero_media.php?action=list_public');
      expect(pubAfterToggle.body.data.length).toBe(1);
      expect(pubAfterToggle.body.data[0].media_url).toBe('/assets/videos/Hotel.mp4');

      // Un compte Business ne peut pas modifier le Hero (403)
      const bizAttempt = await callApi('/api/hero_media.php?action=save_slide', {
        method: 'POST',
        token: abcToken,
        body: { media_url: '/hack.jpg', is_active: true },
      });
      expect(bizAttempt.status).toBe(403);
    });
  });

  // ─── 12.6 TESTS ISOLATION STRICTE CAFÉ RENCONTRE & DEMANDES RDV ───────────
  describe('12.6 Isolation stricte Café Rencontre & Demandes RDV Café', () => {
    it('cloisonne totalement les campagnes et demandes entre MDIV Admin et chaque organisation', async () => {
      // 1. Par défaut ABC n'a pas Café Rencontre -> 403
      const deniedList = await callApi('/api/cafe_rencontre.php?action=list_campaigns&scope=business', {
        token: abcToken,
      });
      expect(deniedList.status).toBe(403);

      // 2. Activer Café Rencontre + Demandes RDV pour ABC (et consultation pour XYZ)
      await callApi('/api/organizations.php?action=save_permissions', {
        method: 'POST',
        token: adminToken,
        body: {
          organization_id: orgAbcId,
          permissions: {
            general: {
              cafe_rencontre: { can_view: true, can_create: true, can_edit: true, can_delete: true, can_export: false },
              cafe_rencontre_requests: { can_view: true, can_create: false, can_edit: true, can_delete: false, can_export: true },
            },
          },
        },
      });
      await callApi('/api/organizations.php?action=save_permissions', {
        method: 'POST',
        token: adminToken,
        body: {
          organization_id: orgXyzId,
          permissions: {
            general: {
              cafe_rencontre: { can_view: true, can_create: false, can_edit: false, can_delete: false, can_export: false },
              cafe_rencontre_requests: { can_view: true, can_create: false, can_edit: false, can_delete: false, can_export: false },
            },
          },
        },
      });

      // 3. Avant création, ABC ne doit voir AUCUNE campagne de MDIV Admin (0 campagne) — même si un cookie Admin traîne dans le navigateur
      const abcBefore = await callApi('/api/cafe_rencontre.php?action=list_campaigns&scope=business', {
        token: abcToken,
        cookie: `mdiv_admin_jwt=${encodeURIComponent(adminToken)}`,
      });
      expect(abcBefore.status).toBe(200);
      expect(abcBefore.body.campaigns.length).toBe(0);

      // 4. ABC crée sa propre campagne Café Rencontre
      const created = await callApi('/api/cafe_rencontre.php?action=save_campaign&scope=business', {
        method: 'POST',
        token: abcToken,
        body: { title: 'Café ABC Privé', location: 'Lyon', validity_type: '24h' },
      });
      expect(created.status).toBe(200);
      const abcCampId = created.body.campaign_id;

      // 5. ABC voit UNIQUEMENT sa campagne (jamais celle de MDIV), XYZ voit 0 campagne, Admin voit TOUTES
      const abcAfter = await callApi('/api/cafe_rencontre.php?action=list_campaigns&scope=business', {
        token: abcToken,
      });
      expect(abcAfter.body.campaigns.map((c: any) => c.id)).toEqual([abcCampId]);

      const xyzList = await callApi('/api/cafe_rencontre.php?action=list_campaigns&scope=business', {
        token: xyzToken,
      });
      expect(xyzList.body.campaigns.length).toBe(0);

      const adminList = await callApi('/api/cafe_rencontre.php?action=list_campaigns&scope=mdiv_admin', {
        token: adminToken,
      });
      expect(adminList.body.campaigns.some((c: any) => c.id === abcCampId)).toBe(true);
      expect(adminList.body.campaigns.length).toBeGreaterThanOrEqual(2);

      // 6. XYZ ne peut pas accéder au détail de la campagne d'ABC (403)
      const crossGet = await callApi(`/api/cafe_rencontre.php?action=get_campaign&id=${abcCampId}&scope=business`, {
        token: xyzToken,
      });
      expect(crossGet.status).toBe(403);
    });
  });
});
