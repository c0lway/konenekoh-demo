# KoneneKoh Dental Suite — Contexto Maestro de Ventas, CRM y Operación Comercial

> **Referencia viva del proyecto.** Este documento conserva el plan comercial, guiones y estrategia de ventas de KoneneKoh, sincronizado con la arquitectura actual del repositorio (`vendor-crm/` aislado + aplicación clínica).

---

## 1. Resumen de la Oferta Comercial Vigente

* **Producto:** KoneneKoh Dental Suite (Sistema integral para clínicas y consultorios dentales).
* **Modelo de precios vigente:**
  * **Instalación / Puesta en marcha (opcional / onboarding inicial):** `$1,000 MXN` (pago único).
  * **Plan Mensual (30 días):** **`$1,500 MXN / mes`** (sin contratos forzosos).
  * **Plan 6 Meses (`SEMESTRAL`, 180 días — 15% dto.):** **`$7,650 MXN`** (precio de lista ~~`$9,000`~~ · equivale a `$1,275 MXN/mes`, ahorro de `$1,350 MXN`). Incluye módulo Multi-Médicos (hasta 10 consultorios).
  * **Plan Anual (`ANUAL`, 365 días — 25% dto.):** **`$13,500 MXN`** (precio de lista ~~`$18,000`~~ · equivale a `$1,125 MXN/mes`, ahorro de `$4,500 MXN`). Incluye Multi-Médicos y soporte prioritario multi-sucursal.
* **Métodos de cobro / renovación:**
  * **Transferencia Electrónica (SPEI — BBVA):**
    * **Entidad Bancaria:** `BBVA`
    * **Titular:** `Rubén Efrén Aguilar Torres`
    * **CLABE Interbancaria:** `012 180 01574026055 3` (`012180015740260553`)
  * **Mercado Pago / Stripe:** Checkout integrado y renovación automática por webhook firmado (HMAC-SHA256).
* **Contacto comercial oficial:** Rubén Aguilar · Teléfono / WhatsApp: `55 6969 3576` · Correo: `coldway@hotmail.com`.
* **Propuesta de valor principal:** Centralizar agenda dental, odontograma FDI, expediente clínico ágil (NOM-004 / NOM-024), recetas membretadas, inventarios Kardex y control de caja/cortes en un solo lugar, sin depender de libretas, Excel ni de estar pegado físicamente a la PC del consultorio.
* **Zonas objetivo iniciales:** Tecámac, Ojo de Agua, Ecatepec, Coacalco y norte de CDMX / Estado de México.

---

## 2. Arquitectura Real del Módulo CRM B2B (Aislado en `vendor-crm/`)

Para proteger el software cliente y evitar exponer datos comerciales o generadores de licencias en las clínicas, el CRM vive completamente separado de la app clínica (`src/` y `server/`):

* **Servidor dedicado:** [`vendor-crm/server.js`](../vendor-crm/server.js) (puerto `5050` por defecto, accesible localmente en `http://127.0.0.1:5050/crm` o por red privada Tailscale en `http://<IP_TAILSCALE>:5050/crm`, iniciado con `npm run crm`).
* **Base de datos independiente:** `keys/vendor-crm.db` (separada de `server/konenekoh.db`), con tablas:
  * `crm_leads`: `id` (PK), `clinica_nombre`, `doctor_nombre`, `telefono` (normalizado a 10 dígitos MX), `email`, `zona`, `direccion`, `estatus` (`Nuevo`, `Llamada 1`, `Demo Agendada`, `Cotización`, `Cerrado`, `Descartado`), `sistema_actual`, `prioridad` (`Alta`, `Media`, `Baja`), `proxima_accion`, `notas_generales`, `pagina_web`, `google_place_id`, `rating`, `user_ratings_total`, `resenas_json`, `cliente_id`, `creado_en`.
  * `crm_interacciones`: `id` (PK), `lead_id` (FK `ON DELETE CASCADE`), `tipo` (`Llamada`, `WhatsApp`, `Demo`, `Visita`, `Nota`), `resultado`, `fecha`.
  * `clientes`, `licencias_emitidas` (firma asimétrica Ed25519 `KK2.*` usando `keys/konenekoh-license-private.pem`) y `release_changelog`.
* **Integración Google Places API (New):**
  * Variables en `.env` (nunca subir a Git):
    ```env
    GOOGLE_PLACES_API_KEY=TU_API_KEY_ROTADA
    GOOGLE_PLACES_REGION=MX
    GOOGLE_PLACES_LANG=es-419
    ```
  * Endpoint backend en [`vendor-crm/routes/crmLeads.js`](../vendor-crm/routes/crmLeads.js): `POST /api/crm/buscar-prospectos` / `POST /crm/buscar-prospectos` con `X-Goog-FieldMask` mínimo.
  * Regla de costos: Disparar búsqueda **solo al pulsar "Buscar"**, nunca en `onChange`.
  * Deduplicación: Normalizar teléfono a 10 dígitos y marcar `yaExiste: true` si ya está en `crm_leads`.

---

## 3. Guiones de Llamada en Frío

### A. Filtro con Recepción (objetivo < 20 seg)
> "Hola, buenos días/tardes. ¿Me comunico a **[Nombre de la clínica]**? Mi nombre es Rubén, de KoneneKoh. Rápido, ¿me podrías apoyar con el nombre del doctor o directora a cargo? Quiero mandarle un dato breve sobre cómo reducir ausencias en la agenda dental sin cambiar su forma de trabajar."

* *Si piden motivo:* "Es un sistema especializado para clínicas dentales —agenda, odontograma y expediente— pensado para que no dependan de libretas ni de estar pegados al consultorio."
* *Si no está:* "Perfecto. ¿En qué horario suele tener 5 minutos libres para marcarle directo, o le puedo dejar un WhatsApp con una demo de 1 minuto?"

### B. Llamada con Doctor / Titular
1. **Apertura:** "Doctor/Doctora **[Apellido]**, gracias por tomarme la llamada. Soy Rubén Aguilar, desarrollador de **KoneneKoh Dental Suite**. Le marco rápido porque estoy apoyando a consultorios en **[Zona]** a ordenar su agenda, historial y cobranza en un solo lugar."
2. **Diagnóstico:** "Hoy en día, ¿cómo están llevando el control de citas y el odontograma: en libreta/Excel o ya usan algún software?"
3. **Puente de valor:**
   * *Libreta/Excel:* "Es súper común. El problema es cuando se cruzan horarios o necesitas revisar un expediente fuera del consultorio."
   * *Otro software:* "Muchos doctores nos comentan que los sistemas viejos de escritorio son pesados o no les dejan ver sus cortes y pacientes desde el celular."
4. **Cierre (demo 10 min):** "No le quito más tiempo. ¿Le parece si le mando hoy por WhatsApp un video de 90 segundos y agendamos una demo de 10 minutos el **[Día]** a las **[Hora]** para ver si encaja con su clínica?"

### C. Manejo de Objeciones
* **"Ya tenemos sistema / No nos interesa":** "Lo entiendo perfectamente. Solo por curiosidad, ¿su sistema actual les deja mandar recordatorios y ver reportes de caja sin depender de la PC del consultorio? Si no les hace falta, no le molesto más."
* **"Mándeme información por correo":** "Claro, se la mando. Para no saturarlo con un PDF largo, ¿prefiere que se lo mande por WhatsApp en formato corto y le confirme si le sirve?"
* **"Estamos cortos de presupuesto":** "Justo por eso lo armamos accesible: $1,500 MXN al mes sin contratos forzosos eternos (o planes de 6 y 12 meses con hasta 25% de descuento). Si quiere, primero vea la demo y usted decide si se paga solo."

---

## 4. Plantillas de WhatsApp (Variables: `{doctor}`, `{clinica}`, `{zona}`)

1. **Primer contacto (tras llamada o sin respuesta):**
   > Hola {doctor}, qué tal. Soy Rubén de KoneneKoh Dental Suite. Te marqué rápido por lo de {clinica} en {zona}. Te dejo este resumen de 1 min de cómo centralizamos agenda, odontograma y expediente clínico sin depender de libretas: [LINK_PRESENTACION_PDF]. Si te hace sentido, te muestro en 10 min cómo funciona.

2. **Envío de folleto / cotización base:**
   > Hola {doctor}, como platicamos, aquí tienes los puntos clave de KoneneKoh:
   > • Agenda dental + recordatorios y control de pacientes
   > • Odontograma FDI y expediente clínico rápido
   > • Acceso claro para revisar operación, recetas y cortes
   > Inversión: desde $1,500 MXN/mes (15% dto. en plan 6 meses y 25% dto. en plan anual; puesta en marcha única de $1,000 MXN). ¿Te acomoda una llamada rápida el jueves a las 11:00 o a las 17:00?

3. **Recordatorio / Seguimiento (48h sin respuesta):**
   > Hola {doctor}, ¿cómo va la semana en {clinica}? Solo retomo el mensaje por si se quedó enterrado. Si quieres, te armo un acceso de prueba rápido para que lo veas con calma. ¿Qué día te queda mejor?

---

## 5. Checklist de Seguridad Pendiente
- [ ] Rotar la `GOOGLE_PLACES_API_KEY` en Google Cloud Console (no reutilizar claves compartidas en chat).
- [ ] Restringir la clave únicamente a **Places API (New)**.
- [ ] Configurar alerta de presupuesto en Google Cloud (ej. `$5–$10 USD`).
- [ ] Confirmar que `.env`, `keys/` y `releases/` permanecen en `.gitignore`.
