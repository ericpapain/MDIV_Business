import type http from 'http';
import { getDb } from '../../database/db-connection';
import { sendJson } from '../errors/error-handler';
import { verifySignedJwt } from '../utils/crypto.utils';

export interface AuthSession {
  companyId: number;
  role: string;
  token: string;
  companyName: string;
  accountType?: 'mdiv_admin' | 'business' | 'saas_company';
  organizationId?: number;
}

export interface AuthCheckResult {
  allowed: boolean;
  companyId?: number;
  role?: string;
}

/**
 * Endpoints publics ou dotés de leur propre garde RBAC granulaire par action.
 */
const PUBLIC_OR_SELF_GUARDED_ROUTES = [
  '/api/auth/login.php',
  '/api/auth/register.php',
  '/api/auth/google_auth.php',
  '/api/auth/forgot_password.php',
  '/api/auth/reset_password.php',
  '/api/company_search.php',
  '/api/company/search',
  '/api/diagnostic_step.php',
  '/api/diagnostic_agents.php',
  '/api/diagnostic_pdf.php',
  '/api/diagnostic_upload.php',
  '/api-public.php',
  '/api-visites.php',
  '/api-avis.php',
  // Routes dotées de leur propre contrôle RBAC strict (requireMdivAdmin / requireAuthenticatedActor)
  '/api-auth.php',
  '/api-admin.php',
  '/api/event_engine.php',
  '/api/organizations.php',
  '/api/business_auth.php',
  '/api/business.php',
  '/api/hero_media.php',
  '/api/cafe_rencontre.php',
];

export function isPublicApiRoute(pathname: string, method: string, urlObj: URL): boolean {
  if (PUBLIC_OR_SELF_GUARDED_ROUTES.some(p => pathname === p || pathname.startsWith(p))) {
    return true;
  }

  if (pathname === '/api-analytics.php') {
    const action = urlObj.searchParams.get('action');
    if (action === 'track' || action === 'ping' || action === 'event') {
      return true;
    }
  }

  if (pathname === '/api/booking_links.php') {
    const action = urlObj.searchParams.get('action');
    if (action === 'get_by_token' || action === 'public_info' || urlObj.searchParams.has('token')) {
      return true;
    }
  }

  if (pathname === '/api/appointments.php') {
    const action = urlObj.searchParams.get('action');
    if (method === 'POST' && (action === 'client_booking' || action === 'public_create')) {
      return true;
    }
  }

  return false;
}

export function extractToken(req: http.IncomingMessage, urlObj: URL): string | null {
  const authHeader = req.headers.authorization;
  if (authHeader && typeof authHeader === 'string') {
    const match = authHeader.match(/^Bearer\s+(.+)$/i);
    if (match) return match[1].trim();
    if (authHeader.trim()) return authHeader.trim();
  }

  const customHeader = req.headers['x-auth-token'];
  if (customHeader && typeof customHeader === 'string') return customHeader.trim();

  const tokenParam = urlObj.searchParams.get('token');
  if (tokenParam) return tokenParam.trim();

  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    const cookies = cookieHeader.split(';').map(c => c.trim());
    for (const c of cookies) {
      if (c.startsWith('mdiv_admin_jwt=')) return decodeURIComponent(c.substring('mdiv_admin_jwt='.length));
      if (c.startsWith('mdiv_business_jwt=')) return decodeURIComponent(c.substring('mdiv_business_jwt='.length));
      if (c.startsWith('mdiv_token=')) return c.substring('mdiv_token='.length);
    }
  }

  return null;
}

export function verifyToken(token: string | null): AuthSession | null {
  if (!token) return null;

  // 1. Vérification JWT signé HMAC-SHA256 (Admin MDIV ou Business)
  const jwt = verifySignedJwt(token);
  if (jwt) {
    if (jwt.account_type === 'mdiv_admin') {
      return {
        companyId: 1,
        organizationId: 1,
        role: 'ADMIN',
        accountType: 'mdiv_admin',
        token,
        companyName: 'MDIV Network',
      };
    }
    if (jwt.account_type === 'business') {
      return {
        companyId: Number(jwt.organization_id || 0),
        organizationId: Number(jwt.organization_id || 0),
        role: jwt.role || 'ORG_ADMIN',
        accountType: 'business',
        token,
        companyName: 'Organisation Business',
      };
    }
  }

  // 2. Format de jeton SaaS Services IA (rétrocompatibilité)
  const match = token.match(/^mdiv_dev_jwt_(\d+)_/);
  if (match) {
    const companyId = parseInt(match[1], 10);
    const db = getDb();
    const company = (db.companies || []).find((c: any) => Number(c.id) === companyId);
    if (company) {
      return {
        companyId: company.id,
        role: company.role || 'ADMIN',
        accountType: 'saas_company',
        token,
        companyName: company.company_name || company.name || 'Mon Entreprise',
      };
    }
  }

  return null;
}

export function requireApiAuth(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  urlObj: URL,
  pathname: string
): AuthCheckResult {
  const method = (req.method || 'GET').toUpperCase();
  const token = extractToken(req, urlObj);
  const session = verifyToken(token);

  const isPublic = isPublicApiRoute(pathname, method, urlObj);

  if (isPublic) {
    return {
      allowed: true,
      companyId: session ? session.companyId : undefined,
      role: session ? session.role : undefined,
    };
  }

  if (!session) {
    sendJson(res, 401, {
      success: false,
      authenticated: false,
      error: "Authentification requise. Veuillez vous connecter pour accéder à cette ressource ou fonctionnalité.",
      code: "UNAUTHORIZED",
    });
    return { allowed: false };
  }

  const isAdminRoute = pathname.startsWith('/api/ai_settings') ||
                       pathname.startsWith('/api/ai_test_provider') ||
                       pathname.startsWith('/api/ai_governance');

  if (isAdminRoute && session.accountType !== 'mdiv_admin' && session.role !== 'ADMIN') {
    sendJson(res, 403, {
      success: false,
      error: "Accès refusé. Privilèges administrateur requis pour cette opération.",
      code: "FORBIDDEN",
    });
    return { allowed: false };
  }

  return {
    allowed: true,
    companyId: session.companyId,
    role: session.role,
  };
}
