# Manual de Instalación Paso a Paso — KoneneKoh Smile Maker (Windows 10 / 11)

Este manual describe cómo instalar, asegurar y operar **KoneneKoh Smile Maker** en una computadora con **Windows 10 o Windows 11** dentro de tu clínica, con acceso privado y cifrado para recepción y consultorios mediante **Tailscale**.

---

## 1. Requisitos Previos en la Clínica

- **Computadora Servidor (Recepción o PC dedicada)**:
  - Windows 10 o Windows 11 (64 bits).
  - Mínimo **8 GB de RAM** y disco **SSD** (fundamental para la velocidad de la base de datos).
  - **No-Break (UPS)** conectado al equipo para evitar apagones súbitos mientras se guardan expedientes clínicos.
  - **Cifrado de disco BitLocker** activado en Windows (protege la privacidad de los expedientes NOM-024 en caso de robo físico del equipo).
- **Software requerido (gratuito)**:
  1. **Node.js LTS (v20 o superior)**: Descargar de [nodejs.org](https://nodejs.org) (botón *LTS*).
  2. **Tailscale para Windows** *(opcional pero altamente recomendado para acceso seguro desde tablets/recepción)*: Descargar de [tailscale.com/download/windows](https://tailscale.com/download/windows).

---

## 2. Preparación de la Carpeta en la PC del Cliente

1. Copia la carpeta del proyecto (por ejemplo a `C:\KoneneKoh\`).
2. **Importante de seguridad**: Verifica que en la PC de la clínica **NO** existan las carpetas privadas de vendedor (`keys/` ni `vendor-crm/`). La PC del cliente únicamente necesita `server/license-public.pem` para validar su licencia.
3. Abre la carpeta `C:\KoneneKoh\` y verifica que exista el archivo `.env` (si no existe, copia `.env.example` y cámbiale el nombre a `.env`).
4. Abre `.env` con el Bloc de Notas y configura tus claves de producción:
   ```env
   NODE_ENV=production
   PORT=5001
   KONENEKOH_AUTH_SECRET=GENERA_AQUI_UNA_CLAVE_ALEATORIA_DE_64_CARACTERES
   BACKUP_INTERVAL_HOURS=24
   BACKUP_RETENTION_COUNT=14
   ```

---

## 3. Primer Arranque del Sistema

1. Entra a la carpeta `C:\KoneneKoh\deploy\`.
2. Haz **doble clic** en el archivo:
   **`Iniciar-KoneneKoh.bat`**
3. En el primer arranque, el script instalará automáticamente las dependencias necesarias, verificará la integridad de la base de datos y encenderá el servidor en el puerto `5001`.
4. Abre Google Chrome o Microsoft Edge en esa misma PC y entra a:
   `http://localhost:5001`

---

## 4. Dejarlo Encendido Automáticamente al Prender Windows (Recomendado)

Para que la recepcionista no tenga que abrir ventanas negras cada mañana:

1. Abre **PowerShell** o **Símbolo del sistema (CMD)** como Administrador.
2. Ejecuta los siguientes comandos una sola vez:
   ```cmd
   cd C:\KoneneKoh
   npm install -g pm2
   pm2 start deploy\ecosystem.config.cjs
   ```
3. Para que PM2 arranque solo si se reinicia Windows, puedes agregar un acceso directo de `Iniciar-KoneneKoh.bat` en la carpeta de Inicio de Windows (`Win + R` → escribe `shell:startup` → Enter), o usar `pm2-windows-startup`.

---

## 5. Conectar Consultorios y Tablets de Forma Segura con Tailscale

Con Tailscale **no necesitas abrir puertos en tu módem ni contratar IP fija**, y nadie fuera de tu clínica podrá ver el sistema.

1. Instala e inicia sesión en **Tailscale** en la PC servidor con la cuenta de la clínica.
2. En PowerShell (una sola vez), activa el túnel HTTPS privado:
   ```powershell
   tailscale serve --bg http://127.0.0.1:5001
   ```
   Esto generará una dirección privada cifrada, por ejemplo:
   `https://pc-recepcion.tu-red.ts.net`
3. Instala la app de **Tailscale** en las laptops, iPads o celulares de los médicos y recepción usando la **misma cuenta**.
4. En el navegador de cualquier equipo autorizado, abre la URL `https://pc-recepcion.tu-red.ts.net` y ¡listo!

---

## 6. Primer Ingreso, Activación de Licencia y Cambio de Contraseña

1. Inicia sesión como Administrador con el usuario inicial (`raguilar` / contraseña inicial configurada).
2. **Cambia de inmediato las contraseñas iniciales**:
   - Ve al menú de usuario arriba a la derecha → **Administración de Usuarios y Roles** → edita la contraseña de `raguilar`, `dra.rebeca`, `dr.carlos` y `recepcion`.
3. **Activa la Licencia del Cliente**:
   - Ve a **Licencia / Suscripción** → **Activar Clave** → pega la llave `KK2...` generada desde tu CRM de Licencias.
4. **Usa el Tour Guiado y el Paciente de Prueba**:
   - Al entrar por primera vez se abrirá automáticamente el **Tour Interactivo**.
   - El médico puede abrir en cualquier momento el expediente **`Paciente de Prueba (Guía Médica)` (`#EXP-GUIA-001`)** para ver ejemplos reales de historia clínica, odontograma FDI, presupuesto, nota de evolución firmada y receta.

---

## 7. Respaldos y Recuperación ante Emergencias

El sistema genera respaldos automáticos cada 24 horas en `C:\KoneneKoh\server\backups\`.

- **Recomendación**: Sincroniza la carpeta `server\backups` con Google Drive, OneDrive o una memoria USB semanalmente.
- **Cómo restaurar un respaldo en caso de falla**:
  1. Detén el servidor (`pm2 stop konenekoh-clinica` o cierra la ventana).
  2. Abre CMD en `C:\KoneneKoh` y ejecuta:
     ```cmd
     npm run restore:latest
     ```
  3. Inicia el servidor nuevamente.
