// server/shared/middleware/rbac.middleware.ts
// Garde de sécurité backend RBAC + Isolation multi-organisations (vérification LIVE en BDD)

import type http from 'http';
import { getDb } from '../../database/db-connection';
import { verifySignedJwt } from '../utils/crypto.utils';
import { sendJson } from '../errors/error-handler';
import { organizationService, type RbacActor } from '../../modules/organizations/organization.service';
import type {
  GeneralPermissionKey,
  EventModulePermissionKey,
  PermissionAction,
} from '../../../src/types/organization';

/**
 * Extrait un token depuis Authorization Bearer, x-auth-token, query ?token=, ou cookies HttpOnly.
 */
export function extractRbacTokens(req: http.IncomingMessage, urlObj: URL): {
  bearerToken: string | null;
  adminCookieToken: string | null;
  businessCookieToken: string | null;
} {
  let bearerToken: string | null = null;
  const authHeader = req.headers.authorization;
  if (authHeader && typeof authHeader === 'string') {
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    bearerToken = match ? match[1].trim() : authHeader.trim();
  }
  if (!bearerToken && typeof req.headers['x-auth-token'] === 'string') {
    bearerToken = req.headers['x-auth-token'].trim();
  }
  if (!bearerToken) {
    const qTok = urlObj.searchParams.get('token');
    if (qTok) bearerToken = qTok.trim();
  }

  let adminCookieToken: string | null = null;
  let businessCookieToken: string | null = null;
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    for (const part of cookieHeader.split(';')) {
      const c = part.trim();
      if (c.startsWith('mdiv_admin_jwt=')) {
        adminCookieToken = decodeURIComponent(c.slice('mdiv_admin_jwt='.length));
      } else if (c.startsWith('mdiv_business_jwt=')) {
        businessCookieToken = decodeURIComponent(c.slice('mdiv_business_jwt='.length));
      }
    }
  }

  return { bearerToken, adminCookieToken, businessCookieToken };
}

/**
 * Résout l'acteur RBAC authentifié avec re-vérification LIVE en base de données.
 * Un compte ou une organisation suspendu(e) est immédiatement bloqué(e).
 */
export function resolveRbacActor(
  req: http.IncomingMessage,
  urlObj: URL,
  preferredScope?: 'mdiv_admin' | 'business'
): { actor: RbacActor | null; errorStatus?: number; errorCode?: string; errorMessage?: string } {
  organizationService.ensureCollections();
  const { bearerToken, adminCookieToken, businessCookieToken } = extractRbacTokens(req, urlObj);

  const candidates: (string | null)[] =
    preferredScope === 'mdiv_admin'
      ? [bearerToken, adminCookieToken]
      : preferredScope === 'business'
      ? [bearerToken, businessCookieToken]
      : [bearerToken, adminCookieToken, businessCookieToken];

  let decoded = null;
  for (const cand of candidates) {
    if (!cand) continue;
    const verified = verifySignedJwt(cand);
    if (verified) {
      if (preferredScope === 'business' && verified.account_type !== 'business') {
        continue;
      }
      decoded = verified;
      break;
    }
  }

  if (!decoded) {
    return {
      actor: null,
      errorStatus: 401,
      errorCode: 'UNAUTHORIZED',
      errorMessage: 'Authentification requise ou session expirée.',
    };
  }

  const db = getDb();

  if (decoded.account_type === 'mdiv_admin') {
    const admin = (db.admins || []).find((a: any) => Number(a.id) === Number(decoded!.admin_id));
    if (!admin) {
      return {
        actor: null,
        errorStatus: 401,
        errorCode: 'UNAUTHORIZED',
        errorMessage: 'Compte administrateur invalide.',
      };
    }
    return {
      actor: {
        accountType: 'mdiv_admin',
        actorId: Number(admin.id),
        email: admin.email || admin.username || 'direction@mdiv-network.com',
        organizationId: 1,
        role: 'MDIV_ADMIN',
        organizationStatus: 'active',
        userStatus: 'active',
      },
    };
  }

  if (decoded.account_type === 'business') {
    const user = (db.organization_users || []).find(
      (u: any) => Number(u.id) === Number(decoded!.user_id)
    );
    if (!user) {
      return {
        actor: null,
        errorStatus: 401,
        errorCode: 'UNAUTHORIZED',
        errorMessage: 'Compte Business introuvable.',
      };
    }
    const org = (db.organizations || []).find(
      (o: any) => Number(o.id) === Number(user.organization_id)
    );
    if (!org) {
      return {
        actor: null,
        errorStatus: 403,
        errorCode: 'ORGANIZATION_NOT_FOUND',
        errorMessage: 'Organisation associée introuvable.',
      };
    }
    if (org.status === 'suspended') {
      return {
        actor: null,
        errorStatus: 403,
        errorCode: 'ORGANIZATION_SUSPENDED',
        errorMessage: 'Votre organisation est suspendue. Accès refusé.',
      };
    }
    if (user.status === 'suspended') {
      return {
        actor: null,
        errorStatus: 403,
        errorCode: 'ACCOUNT_SUSPENDED',
        errorMessage: 'Votre compte utilisateur est suspendu. Accès refusé.',
      };
    }

    return {
      actor: {
        accountType: 'business_user',
        actorId: Number(user.id),
        email: user.email,
        organizationId: Number(org.id),
        role: user.role || 'ORG_ADMIN',
        organizationStatus: 'active',
        userStatus: 'active',
        permissions: organizationService.getPermissionsMatrix(Number(org.id)),
      },
    };
  }

  return {
    actor: null,
    errorStatus: 403,
    errorCode: 'FORBIDDEN',
    errorMessage: 'Type de compte non autorisé pour cette ressource.',
  };
}

/**
 * Exige un administrateur central MDIV. Un compte Business reçoit SYSTÉMATIQUEMENT 403.
 */
export function requireMdivAdmin(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  urlObj: URL
): RbacActor | null {
  const { actor, errorStatus, errorCode, errorMessage } = resolveRbacActor(req, urlObj, 'mdiv_admin');
  if (!actor) {
    sendJson(res, errorStatus || 401, {
      success: false,
      code: errorCode || 'UNAUTHORIZED',
      error: errorMessage || 'Authentification administrateur requise.',
    });
    return null;
  }
  if (actor.accountType !== 'mdiv_admin') {
    sendJson(res, 403, {
      success: false,
      code: 'ADMIN_ONLY',
      error: "Accès interdit : cette ressource est strictement réservée à l'administration MDIV.",
    });
    return null;
  }
  return actor;
}

/**
 * Exige un acteur authentifié (MDIV Admin ou Business actif).
 */
export function requireAuthenticatedActor(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  urlObj: URL,
  preferredScope?: 'mdiv_admin' | 'business'
): RbacActor | null {
  const { actor, errorStatus, errorCode, errorMessage } = resolveRbacActor(req, urlObj, preferredScope);
  if (!actor) {
    sendJson(res, errorStatus || 401, {
      success: false,
      code: errorCode || 'UNAUTHORIZED',
      error: errorMessage || 'Authentification requise.',
    });
    return null;
  }
  return actor;
}

/**
 * Vérifie une permission générale (17 rubriques) + action (view/create/edit/delete/export).
 */
export function assertGeneralPermission(
  actor: RbacActor,
  res: http.ServerResponse,
  permKey: GeneralPermissionKey,
  action: PermissionAction = 'view'
): boolean {
  if (organizationService.hasGeneralPermission(actor, permKey, action)) {
    return true;
  }
  sendJson(res, 403, {
    success: false,
    code: 'PERMISSION_DENIED',
    error: `Permission insuffisante : accès refusé (${permKey}:${action}).`,
  });
  return false;
}

/**
 * Vérifie une permission de module événementiel (8 modules) + action.
 */
export function assertEventModulePermission(
  actor: RbacActor,
  res: http.ServerResponse,
  moduleKey: EventModulePermissionKey,
  action: PermissionAction = 'view'
): boolean {
  if (organizationService.hasEventModulePermission(actor, moduleKey, action)) {
    return true;
  }
  sendJson(res, 403, {
    success: false,
    code: 'EVENT_MODULE_PERMISSION_DENIED',
    error: `Permission module événementiel insuffisante (${moduleKey}:${action}).`,
  });
  return false;
}

/**
 * Vérifie l'isolation stricte d'un événement : MDIV voit tout, un Business ne voit QUE ses événements.
 */
export function assertEventOwnership(
  actor: RbacActor,
  res: http.ServerResponse,
  eventId: number
): any | null {
  organizationService.ensureCollections();
  const db = getDb();
  const ev = (db.events || []).find((e: any) => Number(e.id) === Number(eventId));
  if (!ev) {
    sendJson(res, 404, { success: false, code: 'EVENT_NOT_FOUND', error: 'Événement introuvable.' });
    return null;
  }
  const eventOrgId = Number(ev.organization_id || 1);
  if (actor.accountType === 'business_user' && eventOrgId !== Number(actor.organizationId)) {
    sendJson(res, 403, {
      success: false,
      code: 'TENANT_ISOLATION_VIOLATION',
      error: "Accès refusé : cet événement n'appartient pas à votre organisation.",
    });
    return null;
  }
  return ev;
}
