import crypto from 'crypto';

const WEBHOOK_TOLERANCE_SEC = 300;

export function generateCalendarFeedToken() {
  return `kkcal_${crypto.randomBytes(24).toString('hex')}`;
}

export function safeCompareText(expected, provided) {
  if (!expected || !provided || typeof expected !== 'string' || typeof provided !== 'string') {
    return false;
  }
  const bufA = Buffer.from(expected, 'utf8');
  const bufB = Buffer.from(provided, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// --- VERIFICACIÓN CRIPTOGRÁFICA DE WEBHOOKS (STRIPE & MERCADO PAGO) ---

/**
 * Verifies Stripe `stripe-signature` header: `t=<unix>,v1=<hmac_sha256(t + "." + rawBody, secret)>`.
 */
export function verifyStripeWebhookSignature(rawBody, signatureHeader, secret) {
  if (!secret) {
    return { valid: false, status: 503, error: 'STRIPE_WEBHOOK_SECRET no configurado en el servidor.' };
  }
  if (!signatureHeader || typeof signatureHeader !== 'string') {
    return { valid: false, status: 401, error: 'Cabecera stripe-signature ausente.' };
  }

  const parts = {};
  const v1Sigs = [];
  signatureHeader.split(',').forEach((segment) => {
    const [k, v] = segment.trim().split('=');
    if (k === 'v1' && v) v1Sigs.push(v);
    else if (k && v) parts[k] = v;
  });

  const timestamp = Number(parts.t);
  if (!Number.isFinite(timestamp) || v1Sigs.length === 0) {
    return { valid: false, status: 401, error: 'Formato de cabecera stripe-signature inválido.' };
  }

  const ageSeconds = Math.abs(Math.floor(Date.now() / 1000) - timestamp);
  if (ageSeconds > WEBHOOK_TOLERANCE_SEC) {
    return { valid: false, status: 401, error: 'Firma de webhook Stripe expirada (replay window).' };
  }

  const payloadToSign = `${timestamp}.${rawBody}`;
  const expectedSig = crypto.createHmac('sha256', secret).update(payloadToSign).digest('hex');

  const matched = v1Sigs.some((sig) => safeCompareText(expectedSig, sig));
  if (!matched) {
    return { valid: false, status: 401, error: 'Firma HMAC de Stripe inválida.' };
  }

  return { valid: true, provider: 'Stripe' };
}

/**
 * Verifies Mercado Pago `x-signature` header: `ts=<unix>,v1=<hmac_sha256(manifest, secret)>`.
 * Official manifest template: `id:[data.id];request-id:[x-request-id];ts:[ts];`
 */
export function verifyMercadoPagoWebhookSignature(req, secret) {
  if (!secret) {
    return { valid: false, status: 503, error: 'MERCADOPAGO_WEBHOOK_SECRET no configurado en el servidor.' };
  }
  const xSig = req.headers?.['x-signature'];
  if (!xSig || typeof xSig !== 'string') {
    return { valid: false, status: 401, error: 'Cabecera x-signature ausente.' };
  }

  const parts = {};
  xSig.split(',').forEach((segment) => {
    const [k, v] = segment.trim().split('=');
    if (k && v) parts[k] = v;
  });

  const ts = parts.ts;
  const v1 = parts.v1;
  if (!ts || !v1) {
    return { valid: false, status: 401, error: 'Formato de cabecera x-signature de Mercado Pago inválido.' };
  }

  const tsNum = Number(ts);
  if (Number.isFinite(tsNum)) {
    const tsSec = tsNum > 1e12 ? Math.floor(tsNum / 1000) : tsNum;
    if (Math.abs(Math.floor(Date.now() / 1000) - tsSec) > WEBHOOK_TOLERANCE_SEC) {
      return { valid: false, status: 401, error: 'Firma de webhook Mercado Pago expirada.' };
    }
  }

  const dataId = req.query?.['data.id'] || req.body?.data?.id || '';
  const requestId = req.headers?.['x-request-id'] || '';

  let manifest = '';
  if (dataId) manifest += `id:${String(dataId).toLowerCase()};`;
  if (requestId) manifest += `request-id:${requestId};`;
  manifest += `ts:${ts};`;

  const expectedSig = crypto.createHmac('sha256', secret).update(manifest).digest('hex');
  if (!safeCompareText(expectedSig, v1)) {
    return { valid: false, status: 401, error: 'Firma HMAC de Mercado Pago inválida.' };
  }

  return { valid: true, provider: 'Mercado Pago' };
}

/**
 * Verifies inbound payment webhooks cryptographically against configured provider secrets.
 */
export function verifyPaymentWebhook(req) {
  const rawBody = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(req.body || {});
  const stripeSig = req.headers?.['stripe-signature'];
  const mpSig = req.headers?.['x-signature'];

  if (stripeSig) {
    return verifyStripeWebhookSignature(rawBody, stripeSig, process.env.STRIPE_WEBHOOK_SECRET);
  }
  if (mpSig) {
    return verifyMercadoPagoWebhookSignature(req, process.env.MERCADOPAGO_WEBHOOK_SECRET);
  }

  return {
    valid: false,
    status: 401,
    error: 'Firma criptográfica requerida (cabecera stripe-signature o x-signature).'
  };
}

// --- PASARELA DE PAGOS REAL (STRIPE CHECKOUT / MERCADO PAGO PREFERENCES) ---

export async function createProviderCheckout({ planType, precioMXN, gateway, titular, email }) {
  const appBase = (process.env.APP_BASE_URL || 'http://localhost:5001').replace(/\/$/, '');
  const cleanGateway = String(gateway || 'Stripe').toLowerCase();

  if (cleanGateway.includes('stripe') && process.env.STRIPE_SECRET_KEY) {
    const form = new URLSearchParams();
    form.set('mode', 'payment');
    form.set('success_url', `${appBase}/?checkout=success&provider=stripe`);
    form.set('cancel_url', `${appBase}/?checkout=cancelled`);
    form.set('customer_email', email || 'coldway@hotmail.com');
    form.set('line_items[0][price_data][currency]', 'mxn');
    form.set('line_items[0][price_data][product_data][name]', `Licencia KoneneKoh Smile Maker (${planType})`);
    form.set('line_items[0][price_data][unit_amount]', String(Math.round(precioMXN * 100)));
    form.set('line_items[0][quantity]', '1');
    form.set('metadata[plan]', planType);
    form.set('metadata[titular]', titular || 'Clínica');

    const res = await fetch('https://api.stripe.com/v1/checkout/sessions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: form.toString(),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error?.message || 'Error al crear sesión de pago en Stripe.');
    }
    return {
      mode: 'live',
      provider: 'Stripe',
      sessionId: data.id,
      checkoutUrl: data.url,
    };
  }

  if (cleanGateway.includes('mercado') && process.env.MERCADOPAGO_ACCESS_TOKEN) {
    const isHttpsBase = appBase.startsWith('https://');
    const preferencePayload = {
      items: [
        {
          id: `LIC-${planType}`,
          title: `Licencia KoneneKoh Smile Maker (${planType})`,
          description: `Suscripción clínica KoneneKoh (${planType})`,
          quantity: 1,
          currency_id: 'MXN',
          unit_price: Number(precioMXN),
        },
      ],
      payer: {
        email: email || 'coldway@hotmail.com',
        name: titular || 'Clínica',
      },
      back_urls: {
        success: `${appBase}/?checkout=success&provider=mercadopago`,
        failure: `${appBase}/?checkout=cancelled&provider=mercadopago`,
        pending: `${appBase}/?checkout=pending&provider=mercadopago`,
      },
      external_reference: JSON.stringify({
        plan: planType,
        titular: titular || 'Clínica',
        email: email || 'coldway@hotmail.com',
      }),
      statement_descriptor: 'KONENEKOH DENTAL',
      metadata: {
        plan: planType,
        titular: titular || 'Clínica',
        email: email || 'coldway@hotmail.com',
      },
    };

    if (isHttpsBase) {
      preferencePayload.auto_return = 'approved';
      preferencePayload.notification_url = `${appBase}/api/licencia/webhook?source_news=webhooks`;
    }

    const res = await fetch('https://api.mercadopago.com/checkout/preferences', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.MERCADOPAGO_ACCESS_TOKEN}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(preferencePayload),
    });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.message || data?.error || 'Error al crear preferencia de pago en Mercado Pago.');
    }
    const isSandboxToken = process.env.MERCADOPAGO_ACCESS_TOKEN.startsWith('TEST-');
    return {
      mode: 'live',
      provider: 'Mercado Pago',
      sessionId: data.id,
      checkoutUrl: isSandboxToken ? (data.sandbox_init_point || data.init_point) : (data.init_point || data.sandbox_init_point),
    };
  }

  if (process.env.NODE_ENV === 'production') {
    const err = new Error('Pasarela de pago real no configurada en producción (STRIPE_SECRET_KEY / MERCADOPAGO_ACCESS_TOKEN).');
    err.statusCode = 503;
    throw err;
  }

  return { mode: 'sandbox', provider: gateway };
}

/**
 * Fetches live payment details from Mercado Pago Payments API to verify approval status.
 */
export async function resolveMercadoPagoPayment(paymentId) {
  const accessToken = process.env.MERCADOPAGO_ACCESS_TOKEN;
  if (!accessToken || !paymentId) return null;

  const res = await fetch(`https://api.mercadopago.com/v1/payments/${encodeURIComponent(String(paymentId))}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  const payment = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(payment?.message || `Error consultando pago #${paymentId} en Mercado Pago.`);
  }

  let extRef = {};
  if (typeof payment.external_reference === 'string' && payment.external_reference.startsWith('{')) {
    try {
      extRef = JSON.parse(payment.external_reference);
    } catch {
      extRef = {};
    }
  }

  return {
    id: String(payment.id || paymentId),
    status: payment.status, // 'approved' | 'pending' | 'in_process' | 'rejected' | 'cancelled'
    plan: payment.metadata?.plan || extRef.plan || 'ANUAL',
    email: payment.payer?.email || payment.metadata?.email || extRef.email || 'cliente@konenekoh.com',
    titular: payment.metadata?.titular || extRef.titular || payment.payer?.first_name || 'Clínica Suscriptora',
    transactionAmount: payment.transaction_amount,
  };
}

export function getPaymentGatewaysStatus() {
  return {
    mercadopago: {
      configured: Boolean(process.env.MERCADOPAGO_ACCESS_TOKEN),
      sandboxMode: Boolean(process.env.MERCADOPAGO_ACCESS_TOKEN?.startsWith('TEST-')),
      webhookConfigured: Boolean(process.env.MERCADOPAGO_WEBHOOK_SECRET),
    },
    stripe: {
      configured: Boolean(process.env.STRIPE_SECRET_KEY),
      sandboxMode: Boolean(process.env.STRIPE_SECRET_KEY?.startsWith('sk_test_')),
      webhookConfigured: Boolean(process.env.STRIPE_WEBHOOK_SECRET),
    },
  };
}

// --- CORREO TRANSACCIONAL (RESEND / WEBHOOK RELAY / OUTBOX) ---

function escapeHtml(text) {
  return String(text ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function getEmailProviderStatus() {
  const mailFrom = process.env.MAIL_FROM || 'KoneneKoh Dental <no-reply@konenekoh.com>';
  if (process.env.RESEND_API_KEY) {
    return { configured: true, provider: 'resend', mailFrom };
  }
  if (process.env.MAIL_WEBHOOK_URL) {
    return { configured: true, provider: 'webhook', mailFrom };
  }
  return { configured: false, provider: 'outbox', mailFrom };
}

export async function sendTransactionalEmail({ to, subject, html, text }) {
  const status = getEmailProviderStatus();

  if (status.provider === 'resend') {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: status.mailFrom,
        to: [to],
        subject,
        html,
        text,
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data?.message || 'Error enviando correo con Resend.');
    }
    return { mode: 'resend', status: 'ENVIADO', providerId: data.id || null };
  }

  if (status.provider === 'webhook') {
    const res = await fetch(process.env.MAIL_WEBHOOK_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: status.mailFrom, to, subject, html, text }),
    });
    if (!res.ok) {
      throw new Error(`El relay de correo respondió con HTTP ${res.status}.`);
    }
    return { mode: 'webhook', status: 'ENVIADO', providerId: `relay_${Date.now()}` };
  }

  return {
    mode: 'outbox',
    status: 'REGISTRADO_SIN_PROVEEDOR',
    providerId: `outbox_${Date.now()}`,
  };
}

export function buildClinicalDocumentEmail({ docType, clinica, patient, presupuesto, items = [], pagosSummary }) {
  const primaryColor = /^#[0-9a-f]{3,8}$/i.test(clinica?.color_primario || '') ? clinica.color_primario : '#06b6d4';
  const clinicName = escapeHtml(clinica?.nombre_comercial || 'KoneneKoh Smile Maker');
  const patientName = escapeHtml(patient?.nombre || 'Paciente');
  const exp = escapeHtml(patient?.expediente || '');

  if (docType === 'presupuesto' && presupuesto) {
    const rowsHtml = items.map((it) => `
      <tr>
        <td style="padding:8px;border-bottom:1px solid #e2e8f0;font-family:monospace;">${it.diente ? `#${escapeHtml(it.diente)}` : 'Gral'}</td>
        <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${escapeHtml(it.descripcion)}</td>
        <td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:right;">$${Number(it.total || 0).toFixed(2)} MXN</td>
      </tr>
    `).join('');

    const subject = `Presupuesto Odontológico ${presupuesto.folio} - ${clinica?.nombre_comercial || 'KoneneKoh'}`;
    const html = `
      <div style="font-family:system-ui,-apple-system,sans-serif;max-width:640px;margin:0 auto;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
        <div style="background:${primaryColor};color:#ffffff;padding:20px 24px;">
          <h2 style="margin:0;font-size:18px;">${clinicName}</h2>
          <p style="margin:4px 0 0;font-size:12px;opacity:.9;">Presupuesto Odontológico · Folio ${escapeHtml(presupuesto.folio)}</p>
        </div>
        <div style="padding:24px;color:#1e293b;font-size:13px;line-height:1.5;">
          <p>Estimado(a) <strong>${patientName}</strong> (Expediente <code>${exp}</code>):</p>
          <p>Compartimos el desglose formal de su presupuesto con fecha <strong>${escapeHtml(presupuesto.fecha)}</strong>:</p>
          <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:12px;">
            <thead>
              <tr style="background:#f8fafc;color:#475569;text-align:left;">
                <th style="padding:8px;">Pieza</th>
                <th style="padding:8px;">Tratamiento</th>
                <th style="padding:8px;text-align:right;">Importe</th>
              </tr>
            </thead>
            <tbody>${rowsHtml}</tbody>
          </table>
          <p style="font-size:15px;font-weight:bold;text-align:right;color:${primaryColor};">
            Total Presupuestado: $${Number(presupuesto.total || 0).toFixed(2)} MXN
          </p>
          <hr style="border:none;border-top:1px solid #e2e8f0;margin:20px 0;" />
          <p style="font-size:11px;color:#64748b;">
            ${escapeHtml(clinica?.direccion || '')}<br/>
            Tel: ${escapeHtml(clinica?.telefono || '')} · WhatsApp: ${escapeHtml(clinica?.whatsapp || '')}
          </p>
        </div>
      </div>
    `;
    const text = `${clinica?.nombre_comercial || 'KoneneKoh'} - Presupuesto ${presupuesto.folio} para ${patient?.nombre}. Total: $${Number(presupuesto.total || 0).toFixed(2)} MXN.`;
    return { subject, html, text };
  }

  // Estado de cuenta / pagos
  const pagosRows = (pagosSummary?.pagos || []).map((p) => `
    <tr>
      <td style="padding:8px;border-bottom:1px solid #e2e8f0;font-family:monospace;">${escapeHtml(p.folio_pago)}</td>
      <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${escapeHtml(p.fecha)}</td>
      <td style="padding:8px;border-bottom:1px solid #e2e8f0;">${escapeHtml(p.tipo_pago)}</td>
      <td style="padding:8px;border-bottom:1px solid #e2e8f0;text-align:right;">$${Number(p.monto || 0).toFixed(2)} MXN</td>
    </tr>
  `).join('');

  const subject = `Estado de Cuenta Clínico - ${patient?.nombre || 'Paciente'} - ${clinica?.nombre_comercial || 'KoneneKoh'}`;
  const html = `
    <div style="font-family:system-ui,-apple-system,sans-serif;max-width:640px;margin:0 auto;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
      <div style="background:${primaryColor};color:#ffffff;padding:20px 24px;">
        <h2 style="margin:0;font-size:18px;">${clinicName}</h2>
        <p style="margin:4px 0 0;font-size:12px;opacity:.9;">Estado de Cuenta Oficial · Exp. ${exp}</p>
      </div>
      <div style="padding:24px;color:#1e293b;font-size:13px;line-height:1.5;">
        <p>Paciente: <strong>${patientName}</strong></p>
        <div style="display:flex;gap:12px;background:#f8fafc;padding:12px;border-radius:10px;margin:12px 0;">
          <div><strong>Presupuestado:</strong> $${Number(pagosSummary?.total || 0).toFixed(2)} MXN</div>
          <div><strong>Pagado:</strong> $${Number(pagosSummary?.total_pagado || 0).toFixed(2)} MXN</div>
          <div><strong>Saldo:</strong> $${Number(pagosSummary?.saldo || 0).toFixed(2)} MXN</div>
        </div>
        <table style="width:100%;border-collapse:collapse;margin:16px 0;font-size:12px;">
          <thead>
            <tr style="background:#f8fafc;color:#475569;text-align:left;">
              <th style="padding:8px;">Folio</th>
              <th style="padding:8px;">Fecha</th>
              <th style="padding:8px;">Método</th>
              <th style="padding:8px;text-align:right;">Monto</th>
            </tr>
          </thead>
          <tbody>${pagosRows || '<tr><td colspan="4" style="padding:10px;text-align:center;color:#94a3b8;">Sin abonos registrados</td></tr>'}</tbody>
        </table>
        <p style="font-size:11px;color:#64748b;">
          ${escapeHtml(clinica?.direccion || '')}<br/>
          Tel: ${escapeHtml(clinica?.telefono || '')}
        </p>
      </div>
    </div>
  `;
  const text = `${clinica?.nombre_comercial || 'KoneneKoh'} - Estado de Cuenta de ${patient?.nombre}. Saldo pendiente: $${Number(pagosSummary?.saldo || 0).toFixed(2)} MXN.`;
  return { subject, html, text };
}
