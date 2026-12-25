import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { PublicUser, User } from './types.ts';
import type { Repository } from './db.ts';

const SCRYPT_KEYLEN = 64;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const expected = Buffer.from(expectedHex, 'hex');
  const actual = crypto.scryptSync(password, salt, expected.length);
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
}

export function generateOpaqueToken(): string {
  return `tg_${crypto.randomBytes(32).toString('hex')}`;
}

export function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function toPublicUser(user: User): PublicUser {
  const { password_hash: _ignored, ...pub } = user;
  return pub;
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const match = header.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const token = match[1].trim();
  return token.length > 0 ? token : null;
}

export interface AuthenticatedRequest extends Request {
  authUser?: User;
  authToken?: string;
}

export function createRequireAuth(repo: Repository) {
  return async function requireAuth(
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    try {
      const token = extractBearerToken(req);
      if (!token) {
        res.status(401).json({
          error: 'Unauthorized: missing Authorization Bearer token.',
          code: 'UNAUTHORIZED',
        });
        return;
      }
      const tokenHash = hashToken(token);
      const user = await repo.findUserByTokenHash(tokenHash);
      if (!user) {
        res.status(401).json({
          error: 'Unauthorized: invalid or revoked Bearer token.',
          code: 'UNAUTHORIZED',
        });
        return;
      }
      req.authUser = user;
      req.authToken = token;
      next();
    } catch (err) {
      next(err);
    }
  };
}
