// server/modules/organizations/organization.service.ts
// Service central Multi-Organisations, Utilisateurs Business, Matrice RBAC granulaire & Audit Trail

import { getDb, saveDb } from '../../database/db-connection';
import {
  hashPassword,
  verifyPassword,
  signJwt,
  generateToken,
} from '../../shared/utils/crypto.utils';
import {
  GENERAL_PERMISSIONS_CATALOG,
  EVENT_MODULES_CATALOG,
  EMPTY_PERMISSION_FLAGS,
  createEmptyPermissionsMatrix,
  type GeneralPermissionKey,
  type EventModulePermissionKey,
  type PermissionAction,
  type PermissionFlags,
  type OrganizationPermissionsMatrix,
  type Organization,
  type OrganizationUserPublic,
  type SecurityAuditLog,
} from '../../../src/types/organization';

export interface RbacActor {
  accountType: 'mdiv_admin' | 'business_user';
  actorId: number;
  email: string;
  organizationId: number; // 1 for MDIV Admin, org.id for Business
  role: string;
  organizationStatus: 'active' | 'suspended';
  userStatus: 'active' | 'suspended';
  permissions?: OrganizationPermissionsMatrix;
}

function slugify(input: string): string {
  return (input || 'organisation')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'organisation';
}

function sanitizeUser(u: any): OrganizationUserPublic {
  return {
    id: Number(u.id),
    organization_id: Number(u.organization_id),
    first_name: u.first_name || '',
    last_name: u.last_name || '',
    email: u.email || '',
    phone: u.phone || null,
    role: u.role || 'ORG_ADMIN',
    must_change_password: Boolean(u.must_change_password),
    status: u.status === 'suspended' ? 'suspended' : 'active',
    last_login_at: u.last_login_at || null,
    created_at: u.created_at || new Date().toISOString(),
  };
}

function normalizeFlags(input: any): PermissionFlags {
  const flags: PermissionFlags = {
    can_view: Boolean(input?.can_view),
    can_create: Boolean(input?.can_create),
    can_edit: Boolean(input?.can_edit),
    can_delete: Boolean(input?.can_delete),
    can_export: Boolean(input?.can_export),
  };
  // Si un droit d'écriture/export est accordé, can_view est implicitement activé
  if (flags.can_create || flags.can_edit || flags.can_delete || flags.can_export) {
    flags.can_view = true;
  }
  return flags;
}

export class OrganizationService {
  ensureCollections() {
    const db = getDb();
    let changed = false;

    if (!Array.isArray(db.admins)) {
      db.admins = [
        {
          id: 1,
          username: 'champion',
          email: 'direction@mdiv-network.com',
          password_hash: hashPassword('Champion2018#'),
          created_at: new Date().toISOString(),
        },
      ];
      changed = true;
    }

    if (!Array.isArray(db.organizations)) {
      db.organizations = [];
      changed = true;
    }

    // Garantir la présence de l'entité propriétaire MDIV Network (id = 1)
    const mdivOrg = db.organizations.find((o: any) => Number(o.id) === 1);
    if (!mdivOrg) {
      db.organizations.unshift({
        id: 1,
        slug: 'mdiv-network',
        name: 'MDIV Network',
        org_type: 'Administration Centrale',
        logo_url: '/favicon.png',
        description: 'Organisation propriétaire de la plateforme MDIV Network & BNE.',
        address: 'Troyes & Paris, France',
        country: 'France',
        phone: '',
        email: 'direction@mdiv-network.com',
        contact_name: 'Direction MDIV',
        extra_info: '',
        is_platform_owner: true,
        status: 'active',
        created_at: new Date().toISOString(),
        updated_at: null,
      });
      changed = true;
    }

    if (!Array.isArray(db.organization_users)) {
      db.organization_users = [];
      changed = true;
    }

    if (!Array.isArray(db.organization_permissions)) {
      db.organization_permissions = [];
      changed = true;
    }

    if (!Array.isArray(db.organization_event_permissions)) {
      db.organization_event_permissions = [];
      changed = true;
    }

    if (!Array.isArray(db.security_audit_logs)) {
      db.security_audit_logs = [];
      changed = true;
    }

    // Backfill non destructif des événements existants -> organization_id = 1 (MDIV Network)
    if (Array.isArray(db.events)) {
      for (const ev of db.events) {
        if (!ev.organization_id || Number(ev.organization_id) <= 0) {
          ev.organization_id = 1;
          changed = true;
        }
        if (!ev.publication_status) {
          ev.publication_status = ev.status === 'archived' ? 'archived' : 'published';
          changed = true;
        }
      }
    }

    // Backfill non destructif de event_attendees -> organization_id depuis l'événement parent
    if (Array.isArray(db.event_attendees) && Array.isArray(db.events)) {
      const eventOrgMap = new Map<number, number>();
      for (const ev of db.events) {
        eventOrgMap.set(Number(ev.id), Number(ev.organization_id || 1));
      }
      for (const att of db.event_attendees) {
        if (!att.organization_id) {
          att.organization_id = eventOrgMap.get(Number(att.event_id)) || 1;
          changed = true;
        }
      }
    }

    if (changed) saveDb();
  }

  // ─── JOURNALISATION D'AUDIT SÉCURITÉ ──────────────────────────────────────
  logAudit(entry: {
    actor_type: 'mdiv_admin' | 'business_user' | 'system';
    actor_id?: number | null;
    actor_email?: string | null;
    organization_id?: number | null;
    action: string;
    resource_type: string;
    resource_id?: string | number | null;
    details?: Record<string, any>;
    ip_address?: string | null;
  }) {
    this.ensureCollections();
    const db = getDb();
    // Filtrer tout champ sensible par sécurité absolue
    const safeDetails: Record<string, any> = {};
    if (entry.details) {
      for (const [k, v] of Object.entries(entry.details)) {
        if (/pass|secret|token|hash/i.test(k)) continue;
        safeDetails[k] = v;
      }
    }
    const nextId = db.security_audit_logs.reduce((m: number, l: any) => Math.max(m, Number(l.id) || 0), 0) + 1;
    const record: SecurityAuditLog = {
      id: nextId,
      actor_type: entry.actor_type,
      actor_id: entry.actor_id ?? null,
      actor_email: entry.actor_email ?? null,
      organization_id: entry.organization_id ?? null,
      action: entry.action,
      resource_type: entry.resource_type,
      resource_id: entry.resource_id != null ? String(entry.resource_id) : null,
      details_json: Object.keys(safeDetails).length > 0 ? JSON.stringify(safeDetails) : null,
      ip_address: entry.ip_address ?? null,
      created_at: new Date().toISOString(),
    };
    db.security_audit_logs.unshift(record);
    // Garder les 2000 entrées les plus récentes en dev
    if (db.security_audit_logs.length > 2000) {
      db.security_audit_logs = db.security_audit_logs.slice(0, 2000);
    }
    saveDb();
    return record;
  }

  getAuditLogs(organizationId?: number, limit = 100): SecurityAuditLog[] {
    this.ensureCollections();
    const db = getDb();
    let logs = db.security_audit_logs as SecurityAuditLog[];
    if (organizationId) {
      logs = logs.filter((l) => Number(l.organization_id) === Number(organizationId));
    }
    return logs.slice(0, limit);
  }

  // ─── AUTHENTIFICATION ADMIN MDIV ──────────────────────────────────────────
  verifyAdminCredentials(username: string, password: string): { id: number; username: string; email: string } | null {
    this.ensureCollections();
    const db = getDb();
    const cleanUser = (username || '').trim().toLowerCase();
    const admin = (db.admins || []).find(
      (a: any) => a.username.toLowerCase() === cleanUser || (a.email && a.email.toLowerCase() === cleanUser)
    );
    if (!admin) return null;
    if (!verifyPassword(password, admin.password_hash)) return null;
    return {
      id: Number(admin.id),
      username: admin.username,
      email: admin.email || 'direction@mdiv-network.com',
    };
  }

  // ─── MATRICE DE PERMISSIONS ───────────────────────────────────────────────
  getPermissionsMatrix(organizationId: number): OrganizationPermissionsMatrix {
    this.ensureCollections();
    const db = getDb();
    const matrix = createEmptyPermissionsMatrix();

    // L'organisation MDIV Network (id=1) a tous les droits par défaut
    const org = db.organizations.find((o: any) => Number(o.id) === Number(organizationId));
    if (org?.is_platform_owner) {
      for (const item of GENERAL_PERMISSIONS_CATALOG) {
        matrix.general[item.key] = {
          can_view: true,
          can_create: true,
          can_edit: true,
          can_delete: true,
          can_export: true,
        };
      }
      for (const mod of EVENT_MODULES_CATALOG) {
        matrix.event_modules[mod.key] = {
          can_view: true,
          can_create: true,
          can_edit: true,
          can_delete: true,
          can_export: true,
        };
      }
      return matrix;
    }

    const genRows = (db.organization_permissions || []).filter(
      (r: any) => Number(r.organization_id) === Number(organizationId)
    );
    for (const row of genRows) {
      const k = row.permission_key as GeneralPermissionKey;
      if (k in matrix.general) {
        matrix.general[k] = normalizeFlags(row);
      }
    }

    const evtRows = (db.organization_event_permissions || []).filter(
      (r: any) => Number(r.organization_id) === Number(organizationId)
    );
    for (const row of evtRows) {
      const k = row.module_key as EventModulePermissionKey;
      if (k in matrix.event_modules) {
        matrix.event_modules[k] = normalizeFlags(row);
      }
    }

    return matrix;
  }

  savePermissionsMatrix(
    organizationId: number,
    payload: Partial<OrganizationPermissionsMatrix>,
    actor: RbacActor
  ): OrganizationPermissionsMatrix {
    this.ensureCollections();
    if (actor.accountType !== 'mdiv_admin') {
      throw Object.assign(new Error('Seul un administrateur MDIV peut modifier les permissions.'), { statusCode: 403 });
    }
    const db = getDb();
    const org = db.organizations.find((o: any) => Number(o.id) === Number(organizationId));
    if (!org) {
      throw Object.assign(new Error('Organisation introuvable.'), { statusCode: 404 });
    }

    const now = new Date().toISOString();

    if (payload.general) {
      db.organization_permissions = (db.organization_permissions || []).filter(
        (r: any) => Number(r.organization_id) !== Number(organizationId)
      );
      for (const def of GENERAL_PERMISSIONS_CATALOG) {
        const raw = payload.general[def.key];
        if (!raw) continue;
        const flags = normalizeFlags(raw);
        if (flags.can_view || flags.can_create || flags.can_edit || flags.can_delete || flags.can_export) {
          db.organization_permissions.push({
            organization_id: Number(organizationId),
            permission_key: def.key,
            ...flags,
            updated_at: now,
          });
        }
      }
    }

    if (payload.event_modules) {
      db.organization_event_permissions = (db.organization_event_permissions || []).filter(
        (r: any) => Number(r.organization_id) !== Number(organizationId)
      );
      for (const def of EVENT_MODULES_CATALOG) {
        const raw = payload.event_modules[def.key];
        if (!raw) continue;
        const flags = normalizeFlags(raw);
        if (flags.can_view || flags.can_create || flags.can_edit || flags.can_delete || flags.can_export) {
          db.organization_event_permissions.push({
            organization_id: Number(organizationId),
            module_key: def.key,
            ...flags,
            updated_at: now,
          });
        }
      }
    }

    saveDb();
    const updated = this.getPermissionsMatrix(organizationId);
    this.logAudit({
      actor_type: 'mdiv_admin',
      actor_id: actor.actorId,
      actor_email: actor.email,
      organization_id: Number(organizationId),
      action: 'UPDATE_PERMISSIONS',
      resource_type: 'organization_permissions',
      resource_id: organizationId,
      details: { organization_name: org.name },
    });
    return updated;
  }

  // ─── VÉRIFICATION D'AUTORISATIONS LIVE ────────────────────────────────────
  hasGeneralPermission(actor: RbacActor, key: GeneralPermissionKey, action: PermissionAction = 'view'): boolean {
    if (actor.accountType === 'mdiv_admin') return true;
    if (actor.organizationStatus !== 'active' || actor.userStatus !== 'active') return false;
    const matrix = this.getPermissionsMatrix(actor.organizationId);
    const flags = matrix.general[key] || EMPTY_PERMISSION_FLAGS;
    return Boolean(flags[`can_${action}`]);
  }

  hasEventModulePermission(
    actor: RbacActor,
    moduleKey: EventModulePermissionKey,
    action: PermissionAction = 'view'
  ): boolean {
    if (actor.accountType === 'mdiv_admin') return true;
    if (actor.organizationStatus !== 'active' || actor.userStatus !== 'active') return false;
    const matrix = this.getPermissionsMatrix(actor.organizationId);
    // Doit aussi disposer de l'accès général au module Événements
    if (!matrix.general.events?.can_view) return false;
    const flags = matrix.event_modules[moduleKey] || EMPTY_PERMISSION_FLAGS;
    return Boolean(flags[`can_${action}`]);
  }

  // ─── CRUD ORGANISATIONS (ADMIN MDIV UNIQUEMENT) ───────────────────────────
  private enrichOrganization(org: any, includeDetails = false): Organization {
    const db = getDb();
    const orgId = Number(org.id);
    const orgEvents = (db.events || []).filter((e: any) => Number(e.organization_id || 1) === orgId);
    const orgEventIds = new Set(orgEvents.map((e: any) => Number(e.id)));
    const validAttendees = (db.event_attendees || []).filter(
      (a: any) =>
        orgEventIds.has(Number(a.event_id)) &&
        !['cancelled', 'rejected', 'abandoned'].includes(String(a.status || '').toLowerCase())
    );
    const orgUsers = (db.organization_users || []).filter((u: any) => Number(u.organization_id) === orgId);

    const base: Organization = {
      id: orgId,
      slug: org.slug,
      name: org.name,
      org_type: org.org_type || 'Entreprise',
      logo_url: org.logo_url || null,
      description: org.description || null,
      address: org.address || null,
      country: org.country || 'France',
      phone: org.phone || null,
      email: org.email,
      contact_name: org.contact_name || '',
      extra_info: org.extra_info || null,
      is_platform_owner: Boolean(org.is_platform_owner),
      status: org.status === 'suspended' ? 'suspended' : 'active',
      created_at: org.created_at,
      updated_at: org.updated_at || null,
      events_count: orgEvents.length,
      attendees_count: validAttendees.length,
      users_count: orgUsers.length,
    };

    if (includeDetails) {
      base.users = orgUsers.map(sanitizeUser);
      base.permissions = this.getPermissionsMatrix(orgId);
    }

    return base;
  }

  listOrganizations(filters?: {
    search?: string;
    status?: string;
    org_type?: string;
    page?: number;
    limit?: number;
    include_owner?: boolean;
  }) {
    this.ensureCollections();
    const db = getDb();
    let list = [...(db.organizations || [])];

    if (filters?.include_owner === false) {
      list = list.filter((o: any) => !o.is_platform_owner);
    }
    if (filters?.status && filters.status !== 'all') {
      list = list.filter((o: any) => o.status === filters.status);
    }
    if (filters?.org_type && filters.org_type !== 'all') {
      list = list.filter((o: any) => String(o.org_type || '').toLowerCase() === filters.org_type!.toLowerCase());
    }
    if (filters?.search && filters.search.trim()) {
      const q = filters.search.trim().toLowerCase();
      list = list.filter(
        (o: any) =>
          String(o.name || '').toLowerCase().includes(q) ||
          String(o.email || '').toLowerCase().includes(q) ||
          String(o.contact_name || '').toLowerCase().includes(q) ||
          String(o.country || '').toLowerCase().includes(q)
      );
    }

    // MDIV en premier puis plus récentes
    list.sort((a: any, b: any) => {
      if (a.is_platform_owner && !b.is_platform_owner) return -1;
      if (!a.is_platform_owner && b.is_platform_owner) return 1;
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
    });

    const total = list.length;
    const page = Math.max(1, Number(filters?.page || 1));
    const limit = Math.max(1, Math.min(100, Number(filters?.limit || 20)));
    const paged = list.slice((page - 1) * limit, page * limit).map((o: any) => this.enrichOrganization(o, true));

    return {
      data: paged,
      pagination: {
        total,
        page,
        limit,
        total_pages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  getOrganizationById(id: number): Organization | null {
    this.ensureCollections();
    const db = getDb();
    const org = (db.organizations || []).find((o: any) => Number(o.id) === Number(id));
    if (!org) return null;
    return this.enrichOrganization(org, true);
  }

  createOrganization(payload: any, actor: RbacActor): Organization {
    this.ensureCollections();
    if (actor.accountType !== 'mdiv_admin') {
      throw Object.assign(new Error('Seul un administrateur MDIV peut créer une organisation.'), { statusCode: 403 });
    }
    const db = getDb();

    const name = String(payload.name || '').trim();
    const email = String(payload.email || '').trim().toLowerCase();
    if (!name) throw Object.assign(new Error("Le nom de l'organisation est obligatoire."), { statusCode: 400 });
    if (!email || !email.includes('@')) {
      throw Object.assign(new Error("L'adresse électronique professionnelle est obligatoire."), { statusCode: 400 });
    }

    // Valider les données du compte utilisateur initial si fourni
    const initialUser = payload.initial_user;
    if (initialUser) {
      const uEmail = String(initialUser.email || '').trim().toLowerCase();
      const uPass = String(initialUser.password || '');
      if (!uEmail || !uEmail.includes('@')) {
        throw Object.assign(new Error("L'email du compte Business est obligatoire."), { statusCode: 400 });
      }
      if (uPass.length < 8) {
        throw Object.assign(new Error('Le mot de passe provisoire doit contenir au moins 8 caractères.'), { statusCode: 400 });
      }
      const existingUser = (db.organization_users || []).find(
        (u: any) => String(u.email).toLowerCase() === uEmail
      );
      if (existingUser) {
        throw Object.assign(new Error('Un compte Business existe déjà avec cette adresse e-mail.'), { statusCode: 409 });
      }
    }

    const baseSlug = slugify(name);
    let slug = baseSlug;
    let suffix = 2;
    while ((db.organizations || []).some((o: any) => o.slug === slug)) {
      slug = `${baseSlug}-${suffix++}`;
    }

    const nextOrgId = Math.max(
      1,
      (db.organizations || []).reduce((m: number, o: any) => Math.max(m, Number(o.id) || 0), 0)
    ) + 1;

    const now = new Date().toISOString();
    const newOrg = {
      id: nextOrgId,
      slug,
      name,
      org_type: String(payload.org_type || 'Entreprise').trim(),
      logo_url: payload.logo_url || null,
      description: payload.description || null,
      address: payload.address || null,
      country: String(payload.country || 'France').trim(),
      phone: payload.phone || null,
      email,
      contact_name: String(payload.contact_name || '').trim(),
      extra_info: payload.extra_info || null,
      is_platform_owner: false,
      status: payload.status === 'suspended' ? 'suspended' : 'active',
      created_at: now,
      updated_at: now,
    };

    db.organizations.push(newOrg);

    // Création du compte utilisateur initial associé
    if (initialUser) {
      const nextUserId = (db.organization_users || []).reduce((m: number, u: any) => Math.max(m, Number(u.id) || 0), 0) + 1;
      db.organization_users.push({
        id: nextUserId,
        organization_id: nextOrgId,
        first_name: String(initialUser.first_name || '').trim(),
        last_name: String(initialUser.last_name || '').trim(),
        email: String(initialUser.email).trim().toLowerCase(),
        phone: initialUser.phone || payload.phone || null,
        password_hash: hashPassword(String(initialUser.password)),
        role: initialUser.role || 'ORG_ADMIN',
        must_change_password: initialUser.must_change_password !== false,
        status: initialUser.status === 'suspended' ? 'suspended' : 'active',
        reset_token: null,
        reset_expires: null,
        last_login_at: null,
        created_by_admin_id: actor.actorId,
        created_at: now,
        updated_at: now,
      });
    }

    saveDb();

    // Enregistrement explicite de la matrice de permissions (par défaut TOUT désactivé)
    if (payload.permissions) {
      this.savePermissionsMatrix(nextOrgId, payload.permissions, actor);
    }

    this.logAudit({
      actor_type: 'mdiv_admin',
      actor_id: actor.actorId,
      actor_email: actor.email,
      organization_id: nextOrgId,
      action: 'CREATE_ORGANIZATION',
      resource_type: 'organization',
      resource_id: nextOrgId,
      details: { name, email, has_initial_user: Boolean(initialUser) },
    });

    return this.enrichOrganization(newOrg, true);
  }

  updateOrganization(id: number, payload: any, actor: RbacActor): Organization {
    this.ensureCollections();
    const db = getDb();
    const idx = (db.organizations || []).findIndex((o: any) => Number(o.id) === Number(id));
    if (idx === -1) {
      throw Object.assign(new Error('Organisation introuvable.'), { statusCode: 404 });
    }
    const existing = db.organizations[idx];

    // Un compte Business ne peut jamais modifier une autre organisation ni son statut
    if (actor.accountType === 'business_user') {
      if (Number(actor.organizationId) !== Number(id)) {
        throw Object.assign(new Error('Accès refusé à cette organisation.'), { statusCode: 403 });
      }
      const allowedFields = ['description', 'address', 'country', 'phone', 'contact_name', 'logo_url', 'extra_info'];
      for (const f of allowedFields) {
        if (payload[f] !== undefined) existing[f] = payload[f];
      }
      existing.updated_at = new Date().toISOString();
      saveDb();
      this.logAudit({
        actor_type: 'business_user',
        actor_id: actor.actorId,
        actor_email: actor.email,
        organization_id: Number(id),
        action: 'UPDATE_OWN_ORGANIZATION',
        resource_type: 'organization',
        resource_id: id,
      });
      return this.enrichOrganization(existing, true);
    }

    // Admin MDIV : mise à jour complète (sans jamais supprimer événements/inscriptions en cas de suspension)
    const prevStatus = existing.status;
    if (payload.name !== undefined && String(payload.name).trim()) existing.name = String(payload.name).trim();
    if (payload.org_type !== undefined) existing.org_type = String(payload.org_type).trim();
    if (payload.logo_url !== undefined) existing.logo_url = payload.logo_url;
    if (payload.description !== undefined) existing.description = payload.description;
    if (payload.address !== undefined) existing.address = payload.address;
    if (payload.country !== undefined) existing.country = payload.country;
    if (payload.phone !== undefined) existing.phone = payload.phone;
    if (payload.email !== undefined && String(payload.email).trim()) existing.email = String(payload.email).trim().toLowerCase();
    if (payload.contact_name !== undefined) existing.contact_name = payload.contact_name;
    if (payload.extra_info !== undefined) existing.extra_info = payload.extra_info;
    if (payload.status !== undefined && !existing.is_platform_owner) {
      existing.status = payload.status === 'suspended' ? 'suspended' : 'active';
    }
    existing.updated_at = new Date().toISOString();
    saveDb();

    if (payload.permissions) {
      this.savePermissionsMatrix(id, payload.permissions, actor);
    }

    const action =
      prevStatus !== existing.status
        ? existing.status === 'suspended'
          ? 'SUSPEND_ORGANIZATION'
          : 'REACTIVATE_ORGANIZATION'
        : 'UPDATE_ORGANIZATION';

    this.logAudit({
      actor_type: 'mdiv_admin',
      actor_id: actor.actorId,
      actor_email: actor.email,
      organization_id: Number(id),
      action,
      resource_type: 'organization',
      resource_id: id,
      details: { status: existing.status, name: existing.name },
    });

    return this.enrichOrganization(existing, true);
  }

  // ─── GESTION DES UTILISATEURS BUSINESS (ADMIN MDIV UNIQUEMENT) ────────────
  createOrganizationUser(organizationId: number, payload: any, actor: RbacActor): OrganizationUserPublic {
    this.ensureCollections();
    if (actor.accountType !== 'mdiv_admin') {
      throw Object.assign(new Error('Seul un administrateur MDIV peut créer un compte Business.'), { statusCode: 403 });
    }
    const db = getDb();
    const org = (db.organizations || []).find((o: any) => Number(o.id) === Number(organizationId));
    if (!org) throw Object.assign(new Error('Organisation introuvable.'), { statusCode: 404 });

    const email = String(payload.email || '').trim().toLowerCase();
    const password = String(payload.password || '');
    if (!email || !email.includes('@')) {
      throw Object.assign(new Error('Adresse e-mail valide requise.'), { statusCode: 400 });
    }
    if (password.length < 8) {
      throw Object.assign(new Error('Le mot de passe provisoire doit contenir au moins 8 caractères.'), { statusCode: 400 });
    }
    if ((db.organization_users || []).some((u: any) => String(u.email).toLowerCase() === email)) {
      throw Object.assign(new Error('Un compte Business existe déjà avec cette adresse e-mail.'), { statusCode: 409 });
    }

    const nextId = (db.organization_users || []).reduce((m: number, u: any) => Math.max(m, Number(u.id) || 0), 0) + 1;
    const now = new Date().toISOString();
    const user = {
      id: nextId,
      organization_id: Number(organizationId),
      first_name: String(payload.first_name || '').trim(),
      last_name: String(payload.last_name || '').trim(),
      email,
      phone: payload.phone || null,
      password_hash: hashPassword(password),
      role: payload.role || 'ORG_ADMIN',
      must_change_password: payload.must_change_password !== false,
      status: payload.status === 'suspended' ? 'suspended' : 'active',
      reset_token: null,
      reset_expires: null,
      last_login_at: null,
      created_by_admin_id: actor.actorId,
      created_at: now,
      updated_at: now,
    };

    db.organization_users.push(user);
    saveDb();

    this.logAudit({
      actor_type: 'mdiv_admin',
      actor_id: actor.actorId,
      actor_email: actor.email,
      organization_id: Number(organizationId),
      action: 'CREATE_BUSINESS_USER',
      resource_type: 'organization_user',
      resource_id: nextId,
      details: { email, role: user.role },
    });

    return sanitizeUser(user);
  }

  updateOrganizationUser(userId: number, payload: any, actor: RbacActor): OrganizationUserPublic {
    this.ensureCollections();
    if (actor.accountType !== 'mdiv_admin') {
      throw Object.assign(new Error('Seul un administrateur MDIV peut gérer les comptes Business.'), { statusCode: 403 });
    }
    const db = getDb();
    const user = (db.organization_users || []).find((u: any) => Number(u.id) === Number(userId));
    if (!user) throw Object.assign(new Error('Compte utilisateur introuvable.'), { statusCode: 404 });

    const prevStatus = user.status;
    if (payload.first_name !== undefined) user.first_name = String(payload.first_name).trim();
    if (payload.last_name !== undefined) user.last_name = String(payload.last_name).trim();
    if (payload.phone !== undefined) user.phone = payload.phone;
    if (payload.role !== undefined) user.role = payload.role;
    if (payload.status !== undefined) user.status = payload.status === 'suspended' ? 'suspended' : 'active';
    if (payload.new_password && String(payload.new_password).length >= 8) {
      user.password_hash = hashPassword(String(payload.new_password));
      user.must_change_password = true;
    }
    user.updated_at = new Date().toISOString();
    saveDb();

    this.logAudit({
      actor_type: 'mdiv_admin',
      actor_id: actor.actorId,
      actor_email: actor.email,
      organization_id: Number(user.organization_id),
      action: prevStatus !== user.status
        ? (user.status === 'suspended' ? 'SUSPEND_BUSINESS_USER' : 'REACTIVATE_BUSINESS_USER')
        : 'UPDATE_BUSINESS_USER',
      resource_type: 'organization_user',
      resource_id: userId,
      details: { email: user.email, status: user.status, password_reset: Boolean(payload.new_password) },
    });

    return sanitizeUser(user);
  }

  // ─── AUTHENTIFICATION BUSINESS ────────────────────────────────────────────
  loginBusiness(email: string, password: string) {
    this.ensureCollections();
    const db = getDb();
    const cleanEmail = String(email || '').trim().toLowerCase();
    if (!cleanEmail || !password) {
      throw Object.assign(new Error('Identifiant et mot de passe requis.'), { statusCode: 400 });
    }

    const user = (db.organization_users || []).find(
      (u: any) => String(u.email).toLowerCase() === cleanEmail
    );
    if (!user || !verifyPassword(password, user.password_hash)) {
      throw Object.assign(new Error('Identifiants incorrects.'), { statusCode: 401 });
    }

    const org = (db.organizations || []).find((o: any) => Number(o.id) === Number(user.organization_id));
    if (!org) {
      throw Object.assign(new Error('Organisation associée introuvable.'), { statusCode: 403 });
    }
    if (org.status === 'suspended') {
      throw Object.assign(new Error("Votre organisation est actuellement suspendue. Veuillez contacter l'administration MDIV."), {
        statusCode: 403,
        code: 'ORGANIZATION_SUSPENDED',
      });
    }
    if (user.status === 'suspended') {
      throw Object.assign(new Error("Votre compte utilisateur est suspendu. Veuillez contacter l'administration MDIV."), {
        statusCode: 403,
        code: 'ACCOUNT_SUSPENDED',
      });
    }

    user.last_login_at = new Date().toISOString();
    saveDb();

    const token = signJwt({
      account_type: 'business',
      user_id: Number(user.id),
      organization_id: Number(org.id),
      email: user.email,
      role: user.role || 'ORG_ADMIN',
    });

    this.logAudit({
      actor_type: 'business_user',
      actor_id: Number(user.id),
      actor_email: user.email,
      organization_id: Number(org.id),
      action: 'BUSINESS_LOGIN',
      resource_type: 'session',
      resource_id: user.id,
    });

    return {
      token,
      user: sanitizeUser(user),
      organization: this.enrichOrganization(org, false),
      permissions: this.getPermissionsMatrix(Number(org.id)),
    };
  }

  getBusinessSession(userId: number) {
    this.ensureCollections();
    const db = getDb();
    const user = (db.organization_users || []).find((u: any) => Number(u.id) === Number(userId));
    if (!user) throw Object.assign(new Error('Compte introuvable.'), { statusCode: 401 });

    const org = (db.organizations || []).find((o: any) => Number(o.id) === Number(user.organization_id));
    if (!org) throw Object.assign(new Error('Organisation introuvable.'), { statusCode: 403 });

    if (org.status === 'suspended' || user.status === 'suspended') {
      throw Object.assign(new Error('Compte ou organisation suspendu(e).'), {
        statusCode: 403,
        code: 'ACCOUNT_SUSPENDED',
      });
    }

    return {
      user: sanitizeUser(user),
      organization: this.enrichOrganization(org, false),
      permissions: this.getPermissionsMatrix(Number(org.id)),
    };
  }

  changeBusinessPassword(userId: number, currentPassword: string, newPassword: string) {
    this.ensureCollections();
    const db = getDb();
    const user = (db.organization_users || []).find((u: any) => Number(u.id) === Number(userId));
    if (!user) throw Object.assign(new Error('Compte introuvable.'), { statusCode: 404 });

    if (!verifyPassword(currentPassword, user.password_hash)) {
      throw Object.assign(new Error('Mot de passe actuel incorrect.'), { statusCode: 400 });
    }
    if (!newPassword || newPassword.length < 8) {
      throw Object.assign(new Error('Le nouveau mot de passe doit contenir au moins 8 caractères.'), { statusCode: 400 });
    }

    user.password_hash = hashPassword(newPassword);
    user.must_change_password = false;
    user.updated_at = new Date().toISOString();
    saveDb();

    this.logAudit({
      actor_type: 'business_user',
      actor_id: Number(user.id),
      actor_email: user.email,
      organization_id: Number(user.organization_id),
      action: 'CHANGE_PASSWORD',
      resource_type: 'organization_user',
      resource_id: user.id,
    });

    return { success: true, user: sanitizeUser(user) };
  }

  requestBusinessPasswordReset(email: string) {
    this.ensureCollections();
    const db = getDb();
    const cleanEmail = String(email || '').trim().toLowerCase();
    const user = (db.organization_users || []).find(
      (u: any) => String(u.email).toLowerCase() === cleanEmail
    );
    // Réponse neutre pour ne pas révéler l'existence d'un compte
    if (!user) {
      return { success: true, message: 'Si un compte correspond, un lien de réinitialisation a été généré.' };
    }
    const token = generateToken('rst', 20);
    user.reset_token = token;
    user.reset_expires = new Date(Date.now() + 60 * 60 * 1000).toISOString();
    saveDb();

    this.logAudit({
      actor_type: 'system',
      actor_id: Number(user.id),
      actor_email: user.email,
      organization_id: Number(user.organization_id),
      action: 'REQUEST_PASSWORD_RESET',
      resource_type: 'organization_user',
      resource_id: user.id,
    });

    return {
      success: true,
      message: 'Si un compte correspond, un lien de réinitialisation a été généré.',
    };
  }

  resetBusinessPasswordWithToken(token: string, newPassword: string) {
    this.ensureCollections();
    const db = getDb();
    const user = (db.organization_users || []).find(
      (u: any) => u.reset_token && u.reset_token === token
    );
    if (!user || !user.reset_expires || new Date(user.reset_expires).getTime() < Date.now()) {
      throw Object.assign(new Error('Lien de réinitialisation invalide ou expiré.'), { statusCode: 400 });
    }
    if (!newPassword || newPassword.length < 8) {
      throw Object.assign(new Error('Le nouveau mot de passe doit contenir au moins 8 caractères.'), { statusCode: 400 });
    }
    user.password_hash = hashPassword(newPassword);
    user.must_change_password = false;
    user.reset_token = null;
    user.reset_expires = null;
    user.updated_at = new Date().toISOString();
    saveDb();

    return { success: true, message: 'Mot de passe réinitialisé avec succès.' };
  }

  // ─── TABLEAU DE BORD BUSINESS (DONNÉES RÉELLES CLOISONNÉES) ────────────────
  getBusinessDashboard(actor: RbacActor) {
    this.ensureCollections();
    const db = getDb();
    const orgId = Number(actor.organizationId);
    const org = (db.organizations || []).find((o: any) => Number(o.id) === orgId);
    if (!org) throw Object.assign(new Error('Organisation introuvable.'), { statusCode: 404 });

    const permissions = this.getPermissionsMatrix(orgId);
    const canViewEvents = actor.accountType === 'mdiv_admin' || Boolean(permissions.general.events?.can_view);
    const canViewAttendees =
      actor.accountType === 'mdiv_admin' ||
      (canViewEvents && Boolean(permissions.event_modules.attendees_crm?.can_view));
    const canViewCafe = actor.accountType === 'mdiv_admin' || Boolean(permissions.general.cafe_rencontre?.can_view);
    const canViewCafeRequests =
      actor.accountType === 'mdiv_admin' || Boolean(permissions.general.cafe_rencontre_requests?.can_view);

    const now = Date.now();
    const orgEvents = (db.events || []).filter((e: any) => Number(e.organization_id || 1) === orgId);
    const orgEventIds = new Set(orgEvents.map((e: any) => Number(e.id)));

    const orgCafeCampaigns = (db.cafe_rencontre_campaigns || []).filter(
      (c: any) => Number(c.organization_id || 1) === orgId
    );
    const orgCafeCampaignIds = new Set(orgCafeCampaigns.map((c: any) => Number(c.id)));
    const orgCafeRequests = (db.cafe_rencontre_requests || []).filter((r: any) =>
      orgCafeCampaignIds.has(Number(r.campaign_id))
    );
    const recentCafeRequests = canViewCafeRequests
      ? [...orgCafeRequests]
          .sort((a: any, b: any) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
          .slice(0, 6)
      : [];

    const validAttendees = (db.event_attendees || []).filter(
      (a: any) =>
        orgEventIds.has(Number(a.event_id)) &&
        !['cancelled', 'rejected', 'abandoned'].includes(String(a.status || '').toLowerCase())
    );

    const upcomingEvents = canViewEvents
      ? orgEvents
          .filter((e: any) => new Date(e.date).getTime() >= now && e.publication_status !== 'archived' && e.status !== 'archived')
          .sort((a: any, b: any) => new Date(a.date).getTime() - new Date(b.date).getTime())
          .slice(0, 6)
          .map((e: any) => {
            const count = validAttendees.filter((a: any) => Number(a.event_id) === Number(e.id)).length;
            return {
              id: e.id,
              title: e.title,
              date: e.date,
              location: e.location,
              type: e.type,
              image_url: e.image_url,
              publication_status: e.publication_status || 'published',
              max_attendees: e.max_attendees ?? null,
              attendees_count: count,
              is_registration_open: e.is_registration_open !== 0,
            };
          })
      : [];

    const recentRegistrations = canViewAttendees
      ? [...validAttendees]
          .sort((a: any, b: any) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())
          .slice(0, 10)
          .map((a: any) => {
            const ev = orgEvents.find((e: any) => Number(e.id) === Number(a.event_id));
            return {
              id: a.id,
              event_id: a.event_id,
              event_title: ev?.title || 'Événement',
              first_name: a.first_name,
              last_name: a.last_name,
              email: a.email,
              company: a.company || '',
              status: a.status,
              created_at: a.created_at,
            };
          })
      : [];

    return {
      organization: this.enrichOrganization(org, false),
      permissions,
      stats: {
        events_count: canViewEvents ? orgEvents.length : null,
        upcoming_events_count: canViewEvents ? upcomingEvents.length : null,
        published_events_count: canViewEvents
          ? orgEvents.filter((e: any) => (e.publication_status || 'published') === 'published').length
          : null,
        attendees_count: canViewAttendees ? validAttendees.length : null,
        cafe_campaigns_count: canViewCafe ? orgCafeCampaigns.length : null,
        cafe_active_campaigns_count: canViewCafe
          ? orgCafeCampaigns.filter((c: any) => Boolean(c.is_active)).length
          : null,
        cafe_requests_count: canViewCafeRequests ? orgCafeRequests.length : null,
        cafe_new_requests_count: canViewCafeRequests
          ? orgCafeRequests.filter((r: any) => r.status === 'new').length
          : null,
      },
      upcoming_events: upcomingEvents,
      recent_registrations: recentRegistrations,
      recent_cafe_requests: recentCafeRequests,
    };
  }
}

export const organizationService = new OrganizationService();
