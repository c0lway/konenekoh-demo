import './loadEnv.js';
import crypto from 'crypto';

const DEFAULT_DEV_AUTH_SECRET = 'kk-auth-hmac-secret-key-2026-smile-maker-pro';
const AUTH_SECRET = process.env.KONENEKOH_AUTH_SECRET || process.env.JWT_SECRET || DEFAULT_DEV_AUTH_SECRET;
const TOKEN_TTL_MS = Number(process.env.KONENEKOH_TOKEN_TTL_MS) || 12 * 60 * 60 * 1000; // 12 hours

if (process.env.NODE_ENV === 'production' && AUTH_SECRET === DEFAULT_DEV_AUTH_SECRET) {
  throw new Error(
    '[SECURITY FATAL] KONENEKOH_AUTH_SECRET debe definirse explícitamente en producción.'
  );
}

/**
 *Verifica si una contraseña almacenada ya se encuentra hasheada con scrypt.
 */
export function isPasswordHashed(storedPassword) {
  return typeof storedPassword === 'string' && storedPassword.startsWith('scrypt$');
}

/**
 * Genera un hash criptográfico seguro usando crypto.scryptSync con salt aleatorio de 16 bytes.
 * Formato: scrypt$<saltHex>$<derivedKeyHex>
 */
export function hashPassword(plainPassword) {
  const passwordStr = String(plainPassword || '');
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(passwordStr, salt, 64).toString('hex');
  return `scrypt$${salt}$${derivedKey}`;
}

/**
 * Verifica una contraseña en texto plano contra el valor almacenado en base de datos.
 * Soporta tanto hashes `scrypt$...` como contraseñas legacy en texto plano (indicando `needsUpgrade: true`).
 */
export function verifyPassword(plainPassword, storedPassword) {
  if (!storedPassword || typeof storedPassword !== 'string') {
    return { valid: false, needsUpgrade: false };
  }
  const inputStr = String(plainPassword || '');
  const storedStr = storedPassword;

  if (isPasswordHashed(storedStr)) {
    const parts = storedStr.split('$');
    if (parts.length !== 3) {
      return { valid: false, needsUpgrade: false };
    }
    const [, salt, hashHex] = parts;
    try {
      const derivedBuf = crypto.scryptSync(inputStr, salt, 64);
      const expectedBuf = Buffer.from(hashHex, 'hex');
      if (derivedBuf.length !== expectedBuf.length) {
        return { valid: false, needsUpgrade: false };
      }
      const valid = crypto.timingSafeEqual(derivedBuf, expectedBuf);
      return { valid, needsUpgrade: false };
    } catch {
      return { valid: false, needsUpgrade: false };
    }
  }

  // Comparación segura para contraseñas legacy en texto plano y marcado para migración automática
  const a = Buffer.from(inputStr, 'utf8');
  const b = Buffer.from(storedStr, 'utf8');
  if (a.length !== b.length) {
    return { valid: false, needsUpgrade: false };
  }
  const valid = crypto.timingSafeEqual(a, b);
  return { valid, needsUpgrade: valid };
}

/**
 * Genera un token de sesión firmado con HMAC-SHA256.
 * Formato: KK_AUTH.<base64url(payload)>.<hmacSha256Hex>
 */
export function generateAuthToken(user) {
  const now = Date.now();
  const payload = {
    sub: user.id,
    username: user.username,
    rol: user.rol,
    doctor_id: user.doctor_id ?? null,
    location_id: user.location_id ?? 1,
    iat: now,
    exp: now + TOKEN_TTL_MS,
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(payloadB64)
    .digest('hex');

  return `KK_AUTH.${payloadB64}.${signature}`;
}

/**
 * Verifica criptográficamente un token de sesión y comprueba su vigencia.
 */
export function verifyAuthToken(token) {
  if (!token || typeof token !== 'string') {
    return { valid: false, reason: 'Token no proporcionado.' };
  }

  const parts = token.trim().split('.');
  if (parts.length !== 3 || parts[0] !== 'KK_AUTH') {
    return { valid: false, reason: 'Formato de token inválido.' };
  }

  const [, payloadB64, providedSig] = parts;
  const expectedSig = crypto
    .createHmac('sha256', AUTH_SECRET)
    .update(payloadB64)
    .digest('hex');

  const sigBufA = Buffer.from(providedSig, 'utf8');
  const sigBufB = Buffer.from(expectedSig, 'utf8');
  if (sigBufA.length !== sigBufB.length || !crypto.timingSafeEqual(sigBufA, sigBufB)) {
    return { valid: false, reason: 'Firma de sesión inválida.' };
  }

  try {
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (!payload.exp || Date.now() > payload.exp) {
      return { valid: false, reason: 'La sesión ha expirado.' };
    }
    return { valid: true, payload };
  } catch {
    return { valid: false, reason: 'Payload de sesión corrupto.' };
  }
}

// --- CONTROL DE INTENTOS FALLIDOS DE LOGIN (RATE LIMITING EN MEMORIA) ---
const LOGIN_WINDOW_MS = 15 * 60 * 1000; // 15 minutos
const MAX_LOGIN_ATTEMPTS = 10;
const loginAttemptsMap = new Map();

function getClientIp(req) {
  // Rely on Express req.ip (respects app.set('trust proxy', ...)) instead of spoofable raw X-Forwarded-For
  return req.ip || req.socket?.remoteAddress || 'unknown';
}

function getRateLimitKeys(req) {
  const keys = [`ip:${getClientIp(req)}`];
  const rawUser = req.body?.username;
  if (typeof rawUser === 'string' && rawUser.trim()) {
    keys.push(`user:${rawUser.trim().toLowerCase()}`);
  }
  return keys;
}

export function loginRateLimiter(req, res, next) {
  const keys = getRateLimitKeys(req);
  const now = Date.now();

  for (const key of keys) {
    const entry = loginAttemptsMap.get(key);
    if (entry) {
      if (now - entry.firstAttemptAt > LOGIN_WINDOW_MS) {
        loginAttemptsMap.delete(key);
      } else if (entry.count >= MAX_LOGIN_ATTEMPTS) {
        const minutesLeft = Math.ceil((LOGIN_WINDOW_MS - (now - entry.firstAttemptAt)) / 60000);
        return res.status(429).json({
          error: `Demasiados intentos fallidos de inicio de sesión. Por seguridad, espera ${minutesLeft} minuto(s) antes de volver a intentar.`,
          code: 'RATE_LIMITED',
        });
      }
    }
  }
  next();
}

export function recordFailedLogin(req) {
  const keys = getRateLimitKeys(req);
  const now = Date.now();
  for (const key of keys) {
    const current = loginAttemptsMap.get(key);
    if (!current || now - current.firstAttemptAt > LOGIN_WINDOW_MS) {
      loginAttemptsMap.set(key, { count: 1, firstAttemptAt: now });
    } else {
      current.count += 1;
      loginAttemptsMap.set(key, current);
    }
  }
}

export function clearLoginAttempts(req) {
  const keys = getRateLimitKeys(req);
  for (const key of keys) {
    loginAttemptsMap.delete(key);
  }
}

// --- CABECERAS HTTP DE SEGURIDAD Y CONFIGURACIÓN CORS ---
export function securityHeadersMiddleware(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  next();
}

export function buildCorsOptions() {
  const rawOrigins = process.env.ALLOWED_ORIGINS || '';
  const allowedList = rawOrigins
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);

  return {
    origin(origin, callback) {
      // Permitir peticiones same-origin, herramientas CLI/salud sin Origin, o desarrollo local
      if (!origin) return callback(null, true);
      if (allowedList.length > 0 && allowedList.includes(origin)) {
        return callback(null, true);
      }
      const isPrivateNetworkOrigin =
        /^https?:\/\/(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+|100\.\d+\.\d+\.\d+)(:\d+)?$/i.test(origin) ||
        /^https?:\/\/[a-z0-9-]+\.[a-z0-9-]+\.ts\.net(:\d+)?$/i.test(origin);
      if (isPrivateNetworkOrigin) {
        return callback(null, true);
      }
      if (
        process.env.NODE_ENV !== 'production' &&
        (origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:'))
      ) {
        return callback(null, true);
      }
      if (allowedList.length === 0 && process.env.NODE_ENV !== 'production') {
        return callback(null, true);
      }
      return callback(new Error(`Origen no permitido por CORS: ${origin}`));
    },
    credentials: true,
  };
}

// --- MIDDLEWARES DE AUTENTICACIÓN Y CONTROL DE ROLES (RBAC) ---
export function extractTokenFromRequest(req) {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  if (typeof req.headers['x-auth-token'] === 'string') {
    return req.headers['x-auth-token'].trim();
  }
  if (typeof req.query?.token === 'string') {
    return req.query.token.trim();
  }
  return null;
}

export function createAuthMiddlewares(db) {
  function requireAuth(req, res, next) {
    const token = extractTokenFromRequest(req);
    const verification = verifyAuthToken(token);

    if (!verification.valid) {
      return res.status(401).json({
        error: verification.reason || 'Sesión no válida o expirada. Inicia sesión nuevamente.',
        code: 'UNAUTHORIZED',
      });
    }

    const userId = verification.payload.sub;
    const sql = `
      SELECT u.id, u.username, u.nombre, u.email, u.rol, u.doctor_id, u.location_id, u.activo, u.avatar,
             d.activo as doctor_activo
      FROM usuarios u
      LEFT JOIN doctors d ON u.doctor_id = d.id
      WHERE u.id = ?
    `;

    db.get(sql, [userId], (err, user) => {
      if (err) {
        return res.status(500).json({ error: 'Error interno al verificar sesión de usuario.' });
      }
      if (!user) {
        return res.status(401).json({
          error: 'El usuario de esta sesión ya no existe.',
          code: 'UNAUTHORIZED',
        });
      }
      if (user.activo === 0 || (user.rol !== 'admin' && user.doctor_id && user.doctor_activo === 0)) {
        return res.status(403).json({
          error: 'Acceso bloqueado: Tu cuenta o perfil médico ha sido desactivado por el Administrador.',
          code: 'ACCOUNT_BLOCKED',
        });
      }

      const { doctor_activo: _, ...safeUser } = user;
      req.user = safeUser;
      next();
    });
  }

  function requireRoles(...allowedRoles) {
    return (req, res, next) => {
      const checkRole = () => {
        if (!req.user || !allowedRoles.includes(req.user.rol)) {
          return res.status(403).json({
            error: `Acceso restringido: Tu perfil (${req.user?.rol || 'desconocido'}) no cuenta con permisos para esta operación clínica o administrativa.`,
            code: 'FORBIDDEN_ROLE',
            requiredRoles: allowedRoles,
          });
        }
        next();
      };

      if (req.user) {
        return checkRole();
      }
      return requireAuth(req, res, checkRole);
    };
  }

  return { requireAuth, requireRoles };
}
