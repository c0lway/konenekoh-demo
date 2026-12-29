#!/usr/bin/env bash
cd "$(dirname "$0")"
echo "Iniciando KoneneKoh CRM de Licencias..."
(sleep 1.5 && open "http://127.0.0.1:5050") &
node vendor-crm/server.js
