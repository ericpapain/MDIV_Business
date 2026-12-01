import crypto from 'crypto';

const DEFAULT_JWT_SECRET =
  process.env.JWT_SECRET || 'mdiv_network_secure_rbac_jwt_secret_2026_v2';

export function sha256Hash(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

export function generateToken(prefix = '', bytes = 16): string {
  const randomHex = crypto.randomBytes(bytes).toString('hex');
  return prefix ? `${prefix}-${randomHex}` : randomHex;
}

export function generateId(prefix = 'id'): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Hachage sécurisé de mot de passe via scrypt + sel aléatoire 16 octets.
 * Ne stocke jamais un mot de passe en clair.
 */
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

/**
 * Vérification temps constant d'un mot de passe hashé (scrypt ou compatibilité legacy).
 */
export function verifyPassword(password: string, storedHash: string): boolean {
  if (!password || !storedHash) return false;
  if (storedHash.startsWith('scrypt$')) {
    const parts = storedHash.split('$');
    if (parts.length !== 3) return false;
    const [, salt, originalHex] = parts;
    const derivedBuf = crypto.scryptSync(password, salt, 64);
    const originalBuf = Buffer.from(originalHex, 'hex');
    if (derivedBuf.length !== originalBuf.length) return false;
    return crypto.timingSafeEqual(derivedBuf, originalBuf);
  }
  return false;
}

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const padded = input + '='.repeat((4 - (input.length % 4)) % 4);
  return Buffer.from(padded.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
}

export interface SignedJwtPayload {
  account_type: 'mdiv_admin' | 'business' | 'saas_company';
  user_id?: number;
  admin_id?: number;
  username?: string;
  organization_id?: number;
  company_id?: number;
  email?: string;
  role: string;
  iat?: number;
  exp?: number;
}

export function signJwt(
  payload: Omit<SignedJwtPayload, 'iat' | 'exp'>,
  expiresInSeconds = 60 * 60 * 24 * 7
): string {
  const now = Math.floor(Date.now() / 1000);
  const fullPayload: SignedJwtPayload = {
    ...payload,
    iat: now,
    exp: now + expiresInSeconds,
  };
  const headerB64 = base64UrlEncode(JSON.stringify({ typ: 'JWT', alg: 'HS256' }));
  const payloadB64 = base64UrlEncode(JSON.stringify(fullPayload));
  const signature = crypto
    .createHmac('sha256', DEFAULT_JWT_SECRET)
    .update(`${headerB64}.${payloadB64}`)
    .digest();
  return `${headerB64}.${payloadB64}.${base64UrlEncode(signature)}`;
}

export function verifySignedJwt(token: string): SignedJwtPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [headerB64, payloadB64, sigB64] = parts;
    const expectedSig = base64UrlEncode(
      crypto
        .createHmac('sha256', DEFAULT_JWT_SECRET)
        .update(`${headerB64}.${payloadB64}`)
        .digest()
    );
    const sigBuf = Buffer.from(sigB64);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const decoded = JSON.parse(base64UrlDecode(payloadB64)) as SignedJwtPayload;
    if (decoded.exp && decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}
