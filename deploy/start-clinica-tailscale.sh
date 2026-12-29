#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# KoneneKoh Smile Maker — Arranque Local Seguro con Tailscale (Opción A)
# ==============================================================================

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "1. Verificando requisitos de producción y base de datos..."
npm run prod:check

if [ ! -d "$ROOT_DIR/dist" ]; then
  echo "2. Compilando interfaz de usuario (dist/)..."
  npm run build
else
  echo "2. Bundle de producción (dist/) listo."
fi

echo "3. Verificando estado de Tailscale..."
if command -v tailscale >/dev/null 2>&1; then
  if tailscale status >/dev/null 2>&1; then
    TS_IP=$(tailscale ip -4 2>/dev/null || true)
    TS_DNS=$(tailscale status --json 2>/dev/null | node -e "const d=JSON.parse(require('fs').readFileSync(0,'utf8')); console.log((d.Self?.DNSName||'').replace(/\.$/,''));" 2>/dev/null || true)
    echo "   ✔ Tailscale activo."
    [ -n "$TS_IP" ] && echo "   -> Acceso privado por IP Tailscale: http://${TS_IP}:${PORT:-5001}"
    if [ -n "$TS_DNS" ]; then
      echo "   -> Para activar HTTPS privado dentro de tu Tailnet ejecuta:"
      echo "      tailscale serve --bg http://127.0.0.1:${PORT:-5001}"
      echo "      Luego abre: https://${TS_DNS}"
    fi
  else
    echo "   ⚠ Tailscale instalado pero detenido. Inícialo desde la app de Tailscale o con 'tailscale up'."
  fi
else
  echo "   ⚠ Tailscale no detectado. El servidor iniciará en red local."
fi

echo "4. Iniciando servidor clínico KoneneKoh en modo producción..."
export NODE_ENV=production
exec node server/index.js
