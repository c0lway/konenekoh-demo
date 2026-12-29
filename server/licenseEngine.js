import './loadEnv.js';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { db } from './db.js';
import { getInstalledVersion } from './version.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Legacy HMAC secret (used only for legacy KK.* tokens or dev/test fallback)
const DEV_FALLBACK_LICENSE_SECRET = 'kk-secret-license-signature-master-key-2026-smile-maker';
const DEFAULT_PUBLIC_KEY_PATH = path.join(__dirname, 'license-public.pem');
const DEFAULT_PRIVATE_KEY_PATH = path.resolve(__dirname, '../keys/konenekoh-license-private.pem');

function getLicenseSecret() {
  if (process.env.KONENEKOH_LICENSE_SECRET) {
    return process.env.KONENEKOH_LICENSE_SECRET;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('KONENEKOH_LICENSE_SECRET es obligatorio para verificar licencias legacy en producción.');
  }
  return DEV_FALLBACK_LICENSE_SECRET;
}

export function getLicensePublicKeyPem() {
  if (process.env.KONENEKOH_LICENSE_PUBLIC_KEY) {
    return process.env.KONENEKOH_LICENSE_PUBLIC_KEY.replace(/\\n/g, '\n');
  }
  if (fs.existsSync(DEFAULT_PUBLIC_KEY_PATH)) {
    return fs.readFileSync(DEFAULT_PUBLIC_KEY_PATH, 'utf8');
  }
  return null;
}

export function getLicensePrivateKeyPem() {
  if (process.env.KONENEKOH_LICENSE_PRIVATE_KEY) {
    return process.env.KONENEKOH_LICENSE_PRIVATE_KEY.replace(/\\n/g, '\n');
  }
  if (fs.existsSync(DEFAULT_PRIVATE_KEY_PATH)) {
    return fs.readFileSync(DEFAULT_PRIVATE_KEY_PATH, 'utf8');
  }
  return null;
}

/**
 * Creates a cryptographically signed license token.
 * Prefers asymmetric Ed25519 (KK2.<payload>.<sig>) when the vendor private key is present;
 * falls back to HMAC-SHA256 (KK.<payload>.<hmac>) when only KONENEKOH_LICENSE_SECRET is configured.
 */
export function generateLicenseToken(data, options = {}) {
  const isMulti = data.addon_multi_medicos !== undefined 
    ? Boolean(data.addon_multi_medicos)
    : (data.tipo === 'SEMESTRAL' || data.tipo === 'ANUAL' || data.tipo === 'VITALICIA');

  const maxMedicos = data.max_medicos !== undefined 
    ? Number(data.max_medicos) 
    : (isMulti ? 10 : 1);

  const defaultDays = data.tipo === 'MENSUAL' ? 30 : data.tipo === 'SEMESTRAL' ? 180 : data.tipo === 'DEMO' ? 14 : 365;

  const payload = {
    titular: data.titular || 'KoneneKoh Dental Clinic',
    email: data.email || 'coldway@hotmail.com',
    tipo: data.tipo || 'ANUAL', // 'DEMO' | 'MENSUAL' | 'SEMESTRAL' | 'ANUAL' | 'VITALICIA'
    fecha_emision: data.fecha_emision || new Date().toISOString().split('T')[0],
    fecha_expiracion: data.fecha_expiracion || calculateFutureDate(defaultDays),
    codigo: data.codigo || `KK-${new Date().getFullYear()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`,
    sucursales_max: data.sucursales_max || 5,
    max_medicos: maxMedicos,
    addon_multi_medicos: isMulti,
    actualizaciones_hasta: data.actualizaciones_hasta || data.fecha_expiracion || calculateFutureDate(defaultDays),
    createdAt: Date.now()
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const privateKeyPem = options.privateKeyPem || getLicensePrivateKeyPem();

  if (privateKeyPem) {
    const signatureB64 = crypto
      .sign(null, Buffer.from(payloadB64, 'utf8'), privateKeyPem)
      .toString('base64url');
    return `KK2.${payloadB64}.${signatureB64}`;
  }

  const signature = crypto.createHmac('sha256', getLicenseSecret()).update(payloadB64).digest('hex');
  return `KK.${payloadB64}.${signature}`;
}

/**
 * Verifies a license token cryptographically (Ed25519 KK2.* or legacy HMAC KK.*) and checks expiration.
 */
export function verifyLicenseToken(token, options = {}) {
  if (!token || typeof token !== 'string') {
    return { valid: false, expired: true, isReadOnly: true, reason: 'Token de licencia no proporcionado.' };
  }

  const parts = token.trim().split('.');
  if (parts.length !== 3 || (parts[0] !== 'KK' && parts[0] !== 'KK2')) {
    return { valid: false, expired: true, isReadOnly: true, reason: 'Formato de clave de licencia inválido.' };
  }

  const [prefix, payloadB64, providedSig] = parts;

  if (prefix === 'KK2') {
    const publicKeyPem = options.publicKeyPem || getLicensePublicKeyPem();
    if (!publicKeyPem) {
      return { valid: false, expired: true, isReadOnly: true, reason: 'Llave pública Ed25519 no encontrada para verificar licencia.' };
    }
    try {
      const sigBuf = Buffer.from(String(providedSig || ''), 'base64url');
      const isOk = crypto.verify(null, Buffer.from(payloadB64, 'utf8'), publicKeyPem, sigBuf);
      if (!isOk) {
        return { valid: false, expired: true, isReadOnly: true, reason: 'La firma Ed25519 de la licencia es inválida o ha sido manipulada.' };
      }
    } catch {
      return { valid: false, expired: true, isReadOnly: true, reason: 'Error verificando firma Ed25519 de la licencia.' };
    }
  } else {
    // Verify legacy HMAC-SHA256 signature in constant time
    let expectedSig;
    try {
      expectedSig = crypto.createHmac('sha256', getLicenseSecret()).update(payloadB64).digest('hex');
    } catch (err) {
      return { valid: false, expired: true, isReadOnly: true, reason: err.message };
    }
    const expBuf = Buffer.from(expectedSig, 'utf8');
    const provBuf = Buffer.from(String(providedSig || ''), 'utf8');
    if (expBuf.length !== provBuf.length || !crypto.timingSafeEqual(expBuf, provBuf)) {
      return { valid: false, expired: true, isReadOnly: true, reason: 'La firma criptográfica de la licencia es inválida o ha sido manipulada.' };
    }
  }

  // Parse payload
  let payload;
  try {
    payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch (err) {
    return { valid: false, expired: true, isReadOnly: true, reason: 'No se pudo decodificar el payload de la licencia.' };
  }

  // Check expiration date
  const now = new Date();
  const expDate = new Date(payload.fecha_expiracion + 'T23:59:59');
  const isLifetime = payload.tipo === 'VITALICIA';
  const isExpired = !isLifetime && (now > expDate);
  const diffTime = expDate.getTime() - now.getTime();
  const daysRemaining = isLifetime ? 9999 : Math.max(0, Math.ceil(diffTime / (1000 * 60 * 60 * 24)));

  return {
    valid: true,
    expired: isExpired,
    isReadOnly: isExpired, // When expired, application enters Read-Only Mode
    daysRemaining,
    payload
  };
}

/**
 * Calculates a future date in YYYY-MM-DD
 */
export function calculateFutureDate(daysToAdd) {
  const d = new Date();
  d.setDate(d.getDate() + daysToAdd);
  return d.toISOString().split('T')[0];
}

/**
 * Retrieves the current system license status from SQLite
 */
export function getCurrentLicenseStatus(callback) {
  const sql = `SELECT * FROM licencia_sistema WHERE id = 1`;
  db.get(sql, (err, row) => {
    if (err) return callback(err);

    if (!row || !row.token_activo) {
      // No active license stored -> Read Only mode
      return callback(null, {
        hasLicense: false,
        valid: false,
        expired: true,
        isReadOnly: true,
        daysRemaining: 0,
        tipo: 'SIN_LICENCIA',
        titular: 'Sin registrar',
        fecha_expiracion: null,
        codigo: 'N/A',
        auto_renovacion: 0,
        pasarela: null,
        actualizaciones_habilitadas: false,
        reason: 'No hay ninguna licencia registrada en este sistema. El sistema se encuentra en Modo Consulta (Solo Lectura).'
      });
    }

    const verification = verifyLicenseToken(row.token_activo);

    if (!verification.valid) {
      return callback(null, {
        hasLicense: true,
        valid: false,
        expired: true,
        isReadOnly: true,
        daysRemaining: 0,
        tipo: row.tipo || 'DESCONOCIDO',
        titular: row.titular || 'Desconocido',
        fecha_expiracion: row.fecha_expiracion,
        codigo: row.codigo_licencia,
        auto_renovacion: row.auto_renovacion || 0,
        pasarela: row.pasarela_pago,
        actualizaciones_habilitadas: false,
        reason: verification.reason
      });
    }

    const payload = verification.payload;
    const isExpired = verification.expired;

    // Check updates eligibility
    const updatesUntil = new Date((payload.actualizaciones_hasta || payload.fecha_expiracion) + 'T23:59:59');
    const updatesEligible = !isExpired && (new Date() <= updatesUntil);

    const maxMedicos = payload.max_medicos !== undefined 
      ? payload.max_medicos 
      : ((payload.tipo === 'ANUAL' || payload.tipo === 'VITALICIA') ? 10 : 1);
    const addonMultiMedicos = payload.addon_multi_medicos !== undefined 
      ? payload.addon_multi_medicos 
      : (maxMedicos > 1);

    callback(null, {
      hasLicense: true,
      valid: true,
      expired: isExpired,
      isReadOnly: isExpired,
      daysRemaining: verification.daysRemaining,
      tipo: payload.tipo,
      titular: payload.titular,
      email: payload.email,
      fecha_emision: payload.fecha_emision,
      fecha_expiracion: payload.fecha_expiracion,
      codigo: payload.codigo,
      sucursales_max: payload.sucursales_max,
      max_medicos: maxMedicos,
      addon_multi_medicos: addonMultiMedicos,
      auto_renovacion: row.auto_renovacion || 0,
      pasarela: row.pasarela_pago || 'Stripe / Mercado Pago',
      subscription_id: row.subscription_id,
      actualizaciones_habilitadas: updatesEligible,
      version_instalada: getInstalledVersion(),
      ultima_verificacion: row.updated_at
    });
  });
}

/**
 * Saves and activates a license token in SQLite
 */
export function activateLicenseToken(token, pasarela = null, autoRenovacion = 0, subscriptionId = null, callback) {
  const verification = verifyLicenseToken(token);
  if (!verification.valid) {
    return callback(new Error(verification.reason || 'Token de licencia inválido'));
  }

  const p = verification.payload;
  const sql = `
    INSERT INTO licencia_sistema (
      id, token_activo, codigo_licencia, titular, email, tipo,
      fecha_emision, fecha_expiracion, pasarela_pago, auto_renovacion, subscription_id, updated_at
    ) VALUES (
      1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP
    )
    ON CONFLICT(id) DO UPDATE SET
      token_activo = excluded.token_activo,
      codigo_licencia = excluded.codigo_licencia,
      titular = excluded.titular,
      email = excluded.email,
      tipo = excluded.tipo,
      fecha_emision = excluded.fecha_emision,
      fecha_expiracion = excluded.fecha_expiracion,
      pasarela_pago = excluded.pasarela_pago,
      auto_renovacion = excluded.auto_renovacion,
      subscription_id = excluded.subscription_id,
      updated_at = CURRENT_TIMESTAMP
  `;

  const params = [
    token,
    p.codigo,
    p.titular,
    p.email,
    p.tipo,
    p.fecha_emision,
    p.fecha_expiracion,
    pasarela,
    autoRenovacion ? 1 : 0,
    subscriptionId
  ];

  db.run(sql, params, function(err) {
    if (err) return callback(err);
    getCurrentLicenseStatus(callback);
  });
}

/**
 * Renews the license programmatically (e.g. after successful payment through Stripe/MercadoPago)
 */
export function processLicenseRenewal(planType, pasarela, paymentIntentId, customerEmail, titular, callback) {
  const days = planType === 'ANUAL' ? 365 : planType === 'SEMESTRAL' ? 180 : (planType === 'PRUEBA_REAL' ? 7 : 30);
  
  // Fetch current license to extend from current expiration or from today if already expired
  getCurrentLicenseStatus((err, current) => {
    let baseDate = new Date();
    if (current && current.valid && !current.expired && current.fecha_expiracion) {
      const curExp = new Date(current.fecha_expiracion + 'T23:59:59');
      if (curExp > baseDate) {
        baseDate = curExp;
      }
    }
    
    baseDate.setDate(baseDate.getDate() + days);
    const newExpDate = baseDate.toISOString().split('T')[0];

    const newToken = generateLicenseToken({
      titular: titular || current?.titular || 'KoneneKoh Smile Maker',
      email: customerEmail || current?.email || 'coldway@hotmail.com',
      tipo: planType,
      fecha_emision: new Date().toISOString().split('T')[0],
      fecha_expiracion: newExpDate,
      sucursales_max: 5,
      actualizaciones_hasta: newExpDate
    });

    activateLicenseToken(newToken, pasarela, 1, paymentIntentId, callback);
  });
}
