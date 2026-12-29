# Prompt y Estructura — Presentación Comercial KoneneKoh Dental Suite (HTML → PDF)

## Paso previo (tú, 5 minutos)
Toma 4 o 5 capturas limpias de **KoneneKoh Dental Suite** (con datos ficticios, sin pacientes reales) y guárdalas en [`docs/capturas/`](./capturas/README.md):
1. `agenda.png` — Vista de agenda de citas.
2. `odontograma.png` — Odontograma digital interactivo.
3. `expediente.png` — Expediente clínico e historial del paciente.
4. `caja_cortes.png` — Dashboard de ingresos, pagos o cortes.
5. `logo_konenekoh.png` *(opcional)* — Logo de tu marca.

---

## Prompt exacto para generar la presentación en `/docs/presentacion_konenekoh.html`

```markdown
Lee `docs/CONTEXTO_VENTAS_CRM.md` y crea una presentación comercial moderna, visual y lista para exportar a PDF en `/docs/presentacion_konenekoh.html`.

Requisitos técnicos y visuales:
- Un solo archivo HTML autocontenido (CSS embebido, sin librerías externas que puedan fallar al imprimir).
- Formato horizontal 16:9 optimizado para pantalla y para `@media print` (`size: landscape`, `page-break-after: always`, márgenes limpios y `print-color-adjust: exact`) para que pueda guardarla como PDF con Cmd+P → "Guardar como PDF".
- Respeta exactamente la paleta de colores verde petróleo/esmeralda oscuro, acentos limpios y tipografía profesional de **KoneneKoh — CRM & Licencias**.
- Incluye un botón flotante discreto "Exportar / Guardar PDF" que se oculte automáticamente al imprimir (`@media print`).
- Inserta las capturas reales desde `./capturas/` con bordes redondeados y sombras suaves (si alguna imagen aún no existe, muestra un placeholder elegante indicando el nombre exacto del archivo a colocar en `/docs/capturas/`).

Estructura de las 6 diapositivas:
1. **Portada:** "KoneneKoh Dental Suite — Control total de tu clínica dental desde un solo lugar". Subtítulo con beneficios clave + datos de contacto de Rubén Aguilar.
2. **El problema vs. La solución:** Por qué las libretas, Excel y sistemas viejos de escritorio frenan el consultorio (citas encimadas, expedientes perdidos, cero visibilidad remota) vs. cómo KoneneKoh lo ordena en minutos.
3. **Agenda inteligente y menos ausencias:** Beneficios clave + espacio para captura `./capturas/agenda.png`.
4. **Odontograma y Expediente clínico ágil:** Historial centralizado del paciente + espacio para capturas `./capturas/odontograma.png` y `./capturas/expediente.png`.
5. **Control operativo y caja clara:** Visibilidad de cortes, pagos y operación sin depender de estar pegado a la PC + captura `./capturas/caja_cortes.png`.
6. **Inversión transparente y siguiente paso:**
   - **Instalación y puesta en marcha:** $1,000 MXN (pago único).
   - **Mensualidad:** $1,500 MXN/mes (sin contratos forzosos).
   - **Plan 6 Meses (15% dto.):** $7,650 MXN ($1,275/mes).
   - **Plan Anual (25% dto.):** $13,500 MXN ($1,125/mes).
   - Llamado a la acción claro: "Agenda una demo guiada de 10 minutos hoy mismo" + botón/enlace de WhatsApp.
```
