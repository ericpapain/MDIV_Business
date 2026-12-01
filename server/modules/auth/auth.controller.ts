import type { RequestContext, ParsedRequest } from '../../shared/types/http.types';
import { sendJson, handleHttpError } from '../../shared/errors/error-handler';
import { authService } from './auth.service';
import { organizationService } from '../organizations/organization.service';
import { signJwt } from '../../shared/utils/crypto.utils';
import { resolveRbacActor } from '../../shared/middleware/rbac.middleware';

export class AuthController {
  async handleLogin(ctx: RequestContext, parsed: ParsedRequest) {
    try {
      const rawIdentifier = (parsed.fields.identifier || parsed.fields.email || parsed.fields.siren || '').trim();
      const password = parsed.fields.password || '';
      const result = await authService.loginWithPassword(rawIdentifier, password);
      return sendJson(ctx.res, 200, { success: true, ...result });
    } catch (err) {
      return handleHttpError(ctx.res, err);
    }
  }

  async handleGoogleAuth(ctx: RequestContext, parsed: ParsedRequest) {
    try {
      const accessToken = (parsed.fields.access_token || '').trim();
      const idToken = (parsed.fields.id_token || '').trim();
      const mockUser = parsed.fields.mock_user;
      const result = await authService.loginWithGoogle(accessToken, idToken, mockUser);
      return sendJson(ctx.res, 200, { success: true, ...result });
    } catch (err) {
      return handleHttpError(ctx.res, err);
    }
  }

  async handleRegister(ctx: RequestContext, parsed: ParsedRequest) {
    try {
      const result = await authService.register(parsed.fields);
      return sendJson(ctx.res, 201, { success: true, ...result });
    } catch (err) {
      return handleHttpError(ctx.res, err);
    }
  }

  /**
   * Authentification MDIV Admin (/api-auth.php) — vérifie réellement le mot de passe hashé
   * dans la table admins et émet un JWT signé mdiv_admin (jamais accessible aux comptes Business).
   */
  async handleLegacyAuth(ctx: RequestContext, parsed?: ParsedRequest) {
    const action = ctx.urlObj.searchParams.get('action');

    if (action === 'check') {
      const { actor } = resolveRbacActor(ctx.req, ctx.urlObj, 'mdiv_admin');
      if (actor && actor.accountType === 'mdiv_admin') {
        return sendJson(ctx.res, 200, {
          success: true,
          authenticated: true,
          account_type: 'mdiv_admin',
          user: { id: actor.actorId, username: actor.email, email: actor.email },
        });
      }
      return sendJson(ctx.res, 200, {
        success: true,
        authenticated: false,
      });
    }

    if (action === 'login') {
      const username = String(parsed?.fields?.username || '').trim();
      const password = String(parsed?.fields?.password || '');
      const admin = organizationService.verifyAdminCredentials(username, password);
      if (!admin) {
        return sendJson(ctx.res, 401, {
          success: false,
          message: 'Identifiants administrateur incorrects.',
        });
      }

      const token = signJwt({
        account_type: 'mdiv_admin',
        admin_id: admin.id,
        username: admin.username,
        email: admin.email,
        organization_id: 1,
        role: 'MDIV_ADMIN',
      });

      ctx.res.setHeader(
        'Set-Cookie',
        `mdiv_admin_jwt=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${60 * 60 * 24 * 7}`
      );

      organizationService.logAudit({
        actor_type: 'mdiv_admin',
        actor_id: admin.id,
        actor_email: admin.email,
        organization_id: 1,
        action: 'ADMIN_LOGIN',
        resource_type: 'session',
        resource_id: admin.id,
      });

      return sendJson(ctx.res, 200, {
        success: true,
        token,
        account_type: 'mdiv_admin',
        user: admin,
        message: 'Connexion réussie',
      });
    }

    if (action === 'logout') {
      ctx.res.setHeader(
        'Set-Cookie',
        'mdiv_admin_jwt=; Path=/; HttpOnly; SameSite=Lax; Expires=Thu, 01 Jan 1970 00:00:00 GMT'
      );
      return sendJson(ctx.res, 200, { success: true, message: 'Déconnexion réussie' });
    }

    return sendJson(ctx.res, 400, { success: false, error: 'Action invalide' });
  }
}

export const authController = new AuthController();
