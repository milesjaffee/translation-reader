import type { NextFunction, Request, Response } from 'express';
import { createRemoteJWKSet, decodeJwt, jwtVerify, type JWTPayload } from 'jose';

import { firebaseConfig } from '../app/firebase/firebase.config';

// Firebase ID tokens are RS256 JWTs signed by these Google keys. Verifying them
// with jose (instead of firebase-admin) keeps the server bundle pure ESM, which
// both the Vite dev server and Vercel's function runtime can load.
// https://firebase.google.com/docs/auth/admin/verify-id-tokens#verify_id_tokens_using_a_third-party_jwt_library
const FIREBASE_JWKS = createRemoteJWKSet(
  new URL('https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com'),
);
const ISSUER = `https://securetoken.google.com/${firebaseConfig.projectId}`;

/**
 * Verify a Firebase ID token and return its uid. When FIREBASE_AUTH_EMULATOR_HOST
 * is set, accept the emulator's unsigned tokens (claims are still checked).
 */
async function verifyIdToken(token: string): Promise<string> {
  let payload: JWTPayload;
  if (process.env['FIREBASE_AUTH_EMULATOR_HOST']) {
    payload = decodeJwt(token);
    if (payload.iss !== ISSUER || payload.aud !== firebaseConfig.projectId) {
      throw new Error('Wrong issuer or audience.');
    }
  } else {
    ({ payload } = await jwtVerify(token, FIREBASE_JWKS, {
      algorithms: ['RS256'],
      issuer: ISSUER,
      audience: firebaseConfig.projectId,
    }));
  }
  if (!payload.sub) {
    throw new Error('Token has no subject.');
  }
  return payload.sub;
}

/**
 * Express middleware: rejects requests without a valid Firebase ID token in
 * `Authorization: Bearer <token>`. Verification only needs the project id
 * (tokens are checked against Google's public certs), so no service account.
 */
export async function requireUser(req: Request, res: Response, next: NextFunction) {
  const token = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
  if (!token) {
    res.status(401).json({ detail: 'Sign in to use Cratylus.' });
    return;
  }
  try {
    res.locals['uid'] = await verifyIdToken(token);
  } catch {
    res.status(401).json({ detail: 'Your session has expired. Sign in again.' });
    return;
  }
  next();
}
