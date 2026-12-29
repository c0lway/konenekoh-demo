# Documentación Comercial, Ventas y CRM — KoneneKoh Dental Suite

Esta carpeta centraliza los documentos estratégicos de negocio, ventas, guiones comerciales y material de prospección para **KoneneKoh Dental Suite**.

> **Aislamiento garantizado frente a clientes:** tanto [`scripts/package-windows.mjs`](../scripts/package-windows.mjs) como [`scripts/crear-actualizacion.mjs`](../scripts/crear-actualizacion.mjs) empaquetan únicamente `dist/`, `server/`, `deploy/`, `package.json`, `package-lock.json` y manuales de instalación de Windows. **Ningún archivo dentro de `/docs/` ni `/vendor-crm/` se distribuye en los instaladores o paquetes `.kkupdate` de las clínicas clientes.**

---

## Contenido de esta carpeta

1. **[CONTEXTO_VENTAS_CRM.md](./CONTEXTO_VENTAS_CRM.md)**
   - Oferta comercial vigente, estructura de planes y datos bancarios SPEI.
   - Arquitectura real del CRM B2B aislado en [`vendor-crm/`](../vendor-crm/server.js) (puerto `5050` / `keys/vendor-crm.db`).
   - Guiones de llamada en frío (filtro con recepción, llamada con doctor titular y manejo de objeciones).
   - Plantillas de WhatsApp para seguimiento.
   - Checklist de seguridad operativa (Google Places API, `.env` y llaves).

2. **[PRESENTACION_COMERCIAL_PROMPT.md](./PRESENTACION_COMERCIAL_PROMPT.md)**
   - Estructura de 6 diapositivas y especificaciones técnicas para generar la presentación comercial interactiva exportable a PDF (`/docs/presentacion_konenekoh.html`).

3. **[capturas/](./capturas/README.md)**
   - Carpeta destinada a guardar capturas limpias (con datos ficticios) del sistema para ilustrar el folleto/presentación comercial en PDF.
