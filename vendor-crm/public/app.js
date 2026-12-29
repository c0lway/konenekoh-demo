const TOKEN_KEY = 'konenekoh_vendor_crm_token';
const STATUS_OPTIONS = ['Nuevo', 'Llamada 1', 'Demo Agendada', 'Cotización', 'Cerrado', 'Descartado'];
const INTERACTION_TYPES = ['Llamada', 'WhatsApp', 'Demo', 'Visita', 'Nota'];
const MRR_PER_CLOSE_MXN = 1500;

const QUICK_CALL_OUTCOMES = [
  'Contestó interesado — pidió demo',
  'No contestó / Buzón',
  'Dejé recado con recepción',
  'Pidió llamar más tarde',
  'Cotización enviada',
  'Ya usa otro sistema / No interesa',
];

const STATUS_BADGE_MAP = {
  'Nuevo': 'bg-cyan-50 text-cyan-800 border-cyan-200',
  'Llamada 1': 'bg-amber-50 text-amber-800 border-amber-200',
  'Demo Agendada': 'bg-indigo-50 text-indigo-800 border-indigo-200',
  'Cotización': 'bg-purple-50 text-purple-800 border-purple-200',
  'Cerrado': 'bg-emerald-50 text-emerald-800 border-emerald-200',
  'Descartado': 'bg-slate-100 text-slate-500 border-slate-200',
};

const PRIORITY_BADGE_MAP = {
  Alta: 'bg-rose-50 text-rose-700 border-rose-200',
  Media: 'bg-amber-50 text-amber-700 border-amber-200',
  Baja: 'bg-slate-100 text-slate-600 border-slate-200',
};

const WA_TEMPLATES = [
  {
    id: 'primer_contacto',
    label: '1. Primer contacto',
    desc: 'Presentación breve y demo',
    build: (l) =>
      `Hola ${l.doctor_nombre || 'Doctor(a)'}, gusto en saludarle. Le escribo de KoneneKoh Smile Maker respecto a ${l.clinica_nombre || 'su consultorio'}. Ayudamos a clínicas dentales a agilizar expediente NOM-004, odontograma FDI interactivo, presupuestos y agenda. ¿Tendría 10 minutos esta semana para una demo rápida?`,
  },
  {
    id: 'folleto_demo',
    label: '2. Folleto / Video demo',
    desc: 'Resumen ejecutivo y beneficios',
    build: (l) =>
      `Hola ${l.doctor_nombre || 'Doctor(a)'}, le comparto el resumen ejecutivo y video demo de KoneneKoh Smile Maker para ${l.clinica_nombre || 'su consultorio'}:\n• Odontograma interactivo y presupuestos con impresión profesional\n• Notas NOM-004 y consentimientos digitales\n• Control de pagos, inventario por sucursal y respaldos automáticos\n¿Coordinamos una demo de 15 minutos esta semana?`,
  },
  {
    id: 'recordatorio_cita',
    label: '3. Recordatorio de cita',
    desc: 'Confirmación de demo o llamada',
    build: (l) => {
      const f = l.proxima_accion ? ` programada para el ${formatShortDate(l.proxima_accion)}` : '';
      return `Hola ${l.doctor_nombre || 'Doctor(a)'} de ${l.clinica_nombre || 'su consultorio'}, le recordamos nuestra demostración de KoneneKoh Smile Maker${f}. ¿Me confirma si mantenemos el horario?`;
    },
  },
];

let leadsData = [];
let crmData = { kpis: {}, clientes: [], licencias: [], paths: {} };
let changelogData = { items: [], currentCodeVersion: '2.5.2', liveFeeds: {} };
let leadStatusFilter = 'Todos';
let onlyPendingToday = false;
let clientFilter = 'ALL';
let activeTokenContext = null;
let selectedWaTpl = 'primer_contacto';
let historySelectedType = 'Nota';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

function setToken(tok) {
  if (tok) localStorage.setItem(TOKEN_KEY, tok);
  else localStorage.removeItem(TOKEN_KEY);
}

async function apiFetch(url, options = {}) {
  const token = getToken();
  const headers = { ...(options.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(url, { ...options, headers });
  if (res.status === 401) {
    setToken('');
    showLogin();
    throw new Error('Sesión expirada. Inicia sesión nuevamente.');
  }
  return res;
}

function showLogin() {
  document.getElementById('login-screen').classList.remove('hidden');
  document.getElementById('app-shell').classList.add('hidden');
}

function showApp() {
  document.getElementById('login-screen').classList.add('hidden');
  document.getElementById('app-shell').classList.remove('hidden');
}

function logoutCrm() {
  setToken('');
  showLogin();
}

function formatMxPhone(raw) {
  const digits = String(raw || '').replace(/\D+/g, '');
  if (!digits) return { digits: '', e164: '', display: '' };
  let e164 = digits;
  if (digits.length === 10) e164 = `52${digits}`;
  else if (digits.length === 13 && digits.startsWith('521')) e164 = `52${digits.slice(3)}`;

  const local10 = e164.startsWith('52') && e164.length >= 12 ? e164.slice(2, 12) : digits;
  const display = local10.length === 10 ? `${local10.slice(0, 3)} ${local10.slice(3, 6)} ${local10.slice(6)}` : digits;
  return { digits, e164, display };
}

function getLocalTodayYmd() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function isDueToday(lead) {
  if (!lead.proxima_accion) return false;
  if (lead.estatus === 'Cerrado' || lead.estatus === 'Descartado') return false;
  const part = String(lead.proxima_accion).slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(part) && part <= getLocalTodayYmd();
}

function formatShortDate(val) {
  if (!val) return 'Sin agendar';
  const norm = String(val).includes('T') ? String(val) : String(val).replace(' ', 'T');
  const d = new Date(norm);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleString('es-MX', {
    day: '2-digit',
    month: 'short',
    hour: norm.length > 10 ? '2-digit' : undefined,
    minute: norm.length > 10 ? '2-digit' : undefined,
  });
}

function computeQuickScheduleIso(daysOffset, hoursFromNow) {
  const t = new Date();
  if (hoursFromNow !== undefined) t.setHours(t.getHours() + hoursFromNow, 0, 0, 0);
  else {
    t.setDate(t.getDate() + daysOffset);
    t.setHours(10, 0, 0, 0);
  }
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}T${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
}

function switchTab(tab) {
  ['leads', 'clientes', 'historial', 'cambios', 'migracion'].forEach((t) => {
    document.getElementById(`view-${t}`).classList.toggle('hidden', t !== tab);
    const btn = document.getElementById(`tab-${t}`);
    btn.className =
      t === tab
        ? 'shrink-0 px-3.5 sm:px-4 py-2 text-xs font-black rounded-xl bg-gradient-to-r from-[#0f4c5c] to-teal-800 text-white shadow-xs'
        : 'shrink-0 px-3.5 sm:px-4 py-2 text-xs font-bold rounded-xl bg-white text-slate-600 border border-slate-200 hover:bg-cyan-50';
  });
}

function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
}

async function loadAllData() {
  const [leadsRes, ovRes, chgRes] = await Promise.all([
    apiFetch('/api/crm/leads'),
    apiFetch('/api/crm/overview'),
    apiFetch('/api/crm/changelog'),
  ]);
  leadsData = await leadsRes.json();
  crmData = await ovRes.json();
  changelogData = await chgRes.json();

  document.getElementById('tab-badge-leads').textContent = leadsData.length;
  document.getElementById('tab-badge-clientes').textContent = (crmData.clientes || []).length;
  document.getElementById('tab-badge-historial').textContent = (crmData.licencias || []).length;
  document.getElementById('tab-badge-cambios').textContent = (changelogData.items || []).length;

  renderLeadKpis();
  renderStatusFilterTabs();
  renderLeads();

  document.getElementById('kpi-total').textContent = crmData.kpis.total_clientes || 0;
  document.getElementById('kpi-vigentes').textContent = crmData.kpis.vigentes || 0;
  document.getElementById('kpi-por-vencer').textContent = crmData.kpis.por_vencer || 0;
  document.getElementById('kpi-vencidas').textContent = crmData.kpis.vencidas || 0;
  document.getElementById('kpi-ingresos').textContent = '$' + Number(crmData.kpis.total_ingresos_mxn || 0).toLocaleString('es-MX');
  document.getElementById('path-db').textContent = crmData.paths.dbPath || '';
  document.getElementById('path-priv').textContent = crmData.paths.privateKeyPath || '';
  document.getElementById('path-pub').textContent = crmData.paths.publicKeyPath || '';
  renderClientes();
  renderHistorial();
  renderChangelog();
}

function renderLeadKpis() {
  const cerrados = leadsData.filter((l) => l.estatus === 'Cerrado').length;
  const pendingToday = leadsData.filter(isDueToday).length;

  document.getElementById('lkpi-total').textContent = leadsData.length;
  document.getElementById('lkpi-nuevos').textContent = leadsData.filter((l) => l.estatus === 'Nuevo').length;
  document.getElementById('lkpi-demos').textContent = leadsData.filter((l) => l.estatus === 'Demo Agendada').length;
  document.getElementById('lkpi-cots').textContent = leadsData.filter((l) => l.estatus === 'Cotización').length;
  document.getElementById('lkpi-cerrados').textContent = cerrados;
  document.getElementById('lkpi-mrr').textContent = '$' + (cerrados * MRR_PER_CLOSE_MXN).toLocaleString('es-MX') + '/mes';
  document.getElementById('badge-pending-today').textContent = pendingToday;
}

function renderStatusFilterTabs() {
  const container = document.getElementById('lead-status-filters');
  const tabs = ['Todos', ...STATUS_OPTIONS];
  container.innerHTML =
    '<span class="shrink-0 text-[10px] font-black uppercase text-slate-400 mr-1">Estatus:</span>' +
    tabs
      .map((st) => {
        const active = leadStatusFilter === st;
        return `<button type="button" onclick="setLeadStatusFilter('${esc(st)}')" class="shrink-0 px-3 py-1.5 rounded-xl font-bold border transition-all ${
          active ? 'bg-[#0f4c5c] text-white border-[#0f4c5c]' : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-cyan-50'
        }">${esc(st)}</button>`;
      })
      .join('');
}

function setLeadStatusFilter(st) {
  leadStatusFilter = st;
  renderStatusFilterTabs();
  renderLeads();
}

function togglePendingToday() {
  onlyPendingToday = !onlyPendingToday;
  const btn = document.getElementById('btn-pending-today');
  const badge = document.getElementById('badge-pending-today');
  btn.className = onlyPendingToday
    ? 'px-3 py-2 rounded-2xl text-xs font-black border bg-rose-600 text-white border-rose-600 shadow-xs flex items-center justify-center space-x-1.5 transition-all'
    : 'px-3 py-2 rounded-2xl text-xs font-black border bg-rose-50 text-rose-800 border-rose-200 hover:bg-rose-100 flex items-center justify-center space-x-1.5 transition-all';
  badge.className = onlyPendingToday
    ? 'px-1.5 py-0.5 rounded-full text-[10px] font-black bg-white text-rose-700'
    : 'px-1.5 py-0.5 rounded-full text-[10px] font-black bg-rose-600 text-white';
  renderLeads();
}

function getFilteredLeads() {
  const q = (document.getElementById('lead-search').value || '').trim().toLowerCase();
  const qDigits = q.replace(/\D+/g, '');

  return leadsData.filter((l) => {
    if (leadStatusFilter !== 'Todos' && l.estatus !== leadStatusFilter) return false;
    if (onlyPendingToday && !isDueToday(l)) return false;
    if (!q) return true;
    const textMatch = [l.clinica_nombre, l.doctor_nombre, l.zona, l.telefono].some((v) =>
      String(v || '').toLowerCase().includes(q)
    );
    const digitsMatch = qDigits.length >= 2 && String(l.telefono || '').replace(/\D+/g, '').includes(qDigits);
    return textMatch || digitsMatch;
  });
}

function buildStatusSelectHtml(lead) {
  const cls = STATUS_BADGE_MAP[lead.estatus] || 'bg-slate-100 text-slate-700 border-slate-200';
  return `<select onchange="inlineChangeLeadStatus(${lead.id}, this.value)" class="px-2.5 py-1.5 rounded-xl border text-xs font-bold cursor-pointer ${cls}">
    ${STATUS_OPTIONS.map((st) => `<option value="${esc(st)}" ${lead.estatus === st ? 'selected' : ''}>${esc(st)}</option>`).join('')}
  </select>`;
}

function renderLeads() {
  const rows = getFilteredLeads();
  const tbody = document.getElementById('leads-tbody');
  const mobile = document.getElementById('leads-mobile-cards');

  if (rows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="py-10 text-center text-slate-400">No hay prospectos para mostrar. Usa "+ Nuevo Lead" o "Importar CSV".</td></tr>`;
    mobile.innerHTML = `<div class="bg-white rounded-2xl border border-dashed border-cyan-300 p-8 text-center text-xs text-slate-500">No hay prospectos para mostrar. Usa "+ Nuevo Lead" o "Importar CSV".</div>`;
    return;
  }

  tbody.innerHTML = rows
    .map((l) => {
      const ph = formatMxPhone(l.telefono);
      const due = isDueToday(l);
      const prioCls = PRIORITY_BADGE_MAP[l.prioridad] || PRIORITY_BADGE_MAP.Media;
      return `
      <tr class="hover:bg-cyan-50/40 ${due ? 'bg-rose-50/30' : ''}">
        <td class="py-3 px-4">
          <div class="flex items-center space-x-1.5">
            <button type="button" onclick="openLeadDetailModal(${l.id})" class="font-black text-slate-800 hover:text-[#0077b6] hover:underline text-sm text-left">${esc(l.clinica_nombre)}</button>
            <span class="px-1.5 py-0.5 rounded border text-[9px] font-black uppercase ${prioCls}">${esc(l.prioridad || 'Media')}</span>
          </div>
          <div class="text-slate-500 font-semibold mt-0.5">${esc(l.doctor_nombre || 'Sin doctor')} ${l.zona ? '• ' + esc(l.zona) : ''}</div>
        </td>
        <td class="py-3 px-3 font-mono font-bold text-[#0f4c5c] whitespace-nowrap">${esc(ph.display || l.telefono)}</td>
        <td class="py-3 px-3">${buildStatusSelectHtml(l)}</td>
        <td class="py-3 px-3 whitespace-nowrap">
          ${
            l.proxima_accion
              ? `<span class="px-2.5 py-1 rounded-xl font-bold text-[11px] ${due ? 'bg-rose-100 text-rose-700 border border-rose-200' : 'bg-slate-100 text-slate-600'}">${esc(formatShortDate(l.proxima_accion))}</span>`
              : '<span class="text-slate-400 italic">Sin agendar</span>'
          }
        </td>
        <td class="py-3 px-3 max-w-[200px] truncate text-slate-600" title="${esc(l.ultima_interaccion || '')}">
          ${esc(l.ultima_interaccion || 'Sin interacciones')}
        </td>
        <td class="py-3 px-4">
          <div class="flex items-center justify-end space-x-1.5 whitespace-nowrap">
            <button type="button" onclick="openLeadDetailModal(${l.id})"
              class="px-2.5 py-1.5 bg-cyan-50 hover:bg-cyan-100 text-cyan-900 border border-cyan-200 font-black rounded-xl text-xs" title="Abrir Ficha del Cliente">
              Ficha
            </button>
            <a href="${ph.e164 ? `tel:+${ph.e164}` : '#'}" onclick="openQuickCallModal(${l.id})"
              class="px-3 py-1.5 bg-gradient-to-r from-[#0077b6] to-[#0096c7] text-white font-black rounded-xl text-xs">
              📞 Llamar
            </a>
            <button type="button" onclick="openWhatsAppModal(${l.id})"
              class="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl text-xs">
              WhatsApp
            </button>
            <button type="button" onclick="openHistoryDrawer(${l.id})"
              class="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-xl text-xs">
              Historial (${l.total_interacciones || 0})
            </button>
            <button type="button" onclick="convertLeadToLicense(${l.id})"
              class="px-2.5 py-1.5 bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 font-bold rounded-xl text-xs" title="Convertir a Cliente y Emitir Licencia">
              🔑
            </button>
            <button type="button" onclick="deleteLeadFromList(${l.id})"
              class="px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold rounded-xl text-xs" title="Eliminar Lead">
              🗑️
            </button>
          </div>
        </td>
      </tr>`;
    })
    .join('');

  mobile.innerHTML = rows
    .map((l) => {
      const ph = formatMxPhone(l.telefono);
      const due = isDueToday(l);
      return `
      <div class="bg-white rounded-2xl border p-4 shadow-xs space-y-3 ${due ? 'border-rose-300 ring-1 ring-rose-100' : 'border-slate-200'}">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <button type="button" onclick="openLeadDetailModal(${l.id})" class="text-sm font-black text-slate-800 hover:text-[#0077b6] truncate text-left block w-full">${esc(l.clinica_nombre)}</button>
            <p class="text-xs text-slate-600 font-semibold">${esc(l.doctor_nombre || 'Sin doctor')}</p>
            <p class="text-xs font-mono font-bold text-[#0f4c5c] mt-0.5">${esc(ph.display || l.telefono)} ${l.zona ? '• ' + esc(l.zona) : ''}</p>
          </div>
          ${buildStatusSelectHtml(l)}
        </div>
        ${l.proxima_accion ? `<p class="text-[11px] font-bold ${due ? 'text-rose-600' : 'text-slate-500'}">⏰ ${due ? 'Pendiente hoy: ' : ''}${esc(formatShortDate(l.proxima_accion))}</p>` : ''}
        <div class="grid grid-cols-5 gap-1.5 pt-1 text-xs">
          <a href="${ph.e164 ? `tel:+${ph.e164}` : '#'}" onclick="openQuickCallModal(${l.id})"
            class="col-span-2 py-2.5 bg-gradient-to-r from-[#0077b6] to-[#0096c7] text-white rounded-xl font-black text-center">
            📞 Llamar
          </a>
          <button type="button" onclick="openWhatsAppModal(${l.id})"
            class="py-2.5 bg-emerald-600 text-white rounded-xl font-black">
            WA
          </button>
          <button type="button" onclick="openLeadDetailModal(${l.id})"
            class="py-2.5 bg-cyan-50 text-cyan-900 border border-cyan-200 rounded-xl font-black">
            Ficha
          </button>
          <button type="button" onclick="deleteLeadFromList(${l.id})"
            class="py-2.5 bg-rose-50 text-rose-700 border border-rose-200 rounded-xl font-bold">
            🗑️
          </button>
        </div>
      </div>`;
    })
    .join('');
}

async function inlineChangeLeadStatus(leadId, newStatus) {
  const target = leadsData.find((l) => l.id === leadId);
  const prev = target?.estatus;
  if (target) target.estatus = newStatus;
  renderLeadKpis();
  renderLeads();
  try {
    await apiFetch(`/api/crm/leads/${leadId}/estatus`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ estatus: newStatus }),
    });
  } catch (err) {
    if (target) target.estatus = prev;
    renderLeadKpis();
    renderLeads();
    alert(err.message || 'No se pudo cambiar el estatus.');
  }
}

function openQuickCallModal(leadId) {
  const lead = leadsData.find((l) => l.id === leadId);
  if (!lead) return;
  const ph = formatMxPhone(lead.telefono);

  document.getElementById('qc-lead-id').value = lead.id;
  document.getElementById('qc-title').textContent = lead.clinica_nombre;
  document.getElementById('qc-doctor').textContent = lead.doctor_nombre || 'Sin doctor registrado';
  document.getElementById('qc-phone-display').textContent = ph.display || lead.telefono;
  document.getElementById('qc-tel-link').href = ph.e164 ? `tel:+${ph.e164}` : '#';
  document.getElementById('qc-resultado').value = '';

  const sel = document.getElementById('qc-estatus');
  const nextStatus = lead.estatus === 'Nuevo' ? 'Llamada 1' : lead.estatus;
  sel.innerHTML = STATUS_OPTIONS.map((s) => `<option value="${esc(s)}" ${s === nextStatus ? 'selected' : ''}>${esc(s)}</option>`).join('');

  document.getElementById('qc-proxima').value = lead.proxima_accion
    ? String(lead.proxima_accion).replace(' ', 'T').slice(0, 16)
    : computeQuickScheduleIso(1);

  document.getElementById('qc-presets').innerHTML = QUICK_CALL_OUTCOMES.map(
    (txt) => `<button type="button" onclick="applyCallPreset('${esc(txt)}')" class="px-2.5 py-1 bg-slate-50 hover:bg-cyan-50 border border-slate-200 rounded-xl text-[11px] font-bold text-slate-700">${esc(txt)}</button>`
  ).join('');

  document.getElementById('quick-call-modal').classList.remove('hidden');
}

function applyCallPreset(txt) {
  document.getElementById('qc-resultado').value = txt;
  const sel = document.getElementById('qc-estatus');
  if (txt.includes('demo')) sel.value = 'Demo Agendada';
  else if (txt.includes('Cotización')) sel.value = 'Cotización';
  else if (txt.includes('No interesa')) sel.value = 'Descartado';
}

function setQuickCallDate(days, hours) {
  document.getElementById('qc-proxima').value = computeQuickScheduleIso(days, hours);
}

async function saveQuickCall(e) {
  e.preventDefault();
  const leadId = Number(document.getElementById('qc-lead-id').value);
  const resultado = document.getElementById('qc-resultado').value.trim();
  const estatus = document.getElementById('qc-estatus').value;
  const proxima = document.getElementById('qc-proxima').value || null;
  if (!resultado) return;

  await apiFetch(`/api/crm/leads/${leadId}/interacciones`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tipo: 'Llamada', resultado }),
  });
  await apiFetch(`/api/crm/leads/${leadId}/estatus`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ estatus, proxima_accion: proxima }),
  });
  closeModal('quick-call-modal');
  await loadAllData();
}

function openWhatsAppModal(leadId) {
  const lead = leadsData.find((l) => l.id === leadId);
  if (!lead) return;
  const ph = formatMxPhone(lead.telefono);

  document.getElementById('wa-lead-id').value = lead.id;
  document.getElementById('wa-title').textContent = lead.clinica_nombre;
  document.getElementById('wa-phone-label').textContent = ph.display || lead.telefono;
  selectedWaTpl = 'primer_contacto';
  renderWaTemplates(lead);
  document.getElementById('wa-modal').classList.remove('hidden');
}

function renderWaTemplates(lead) {
  document.getElementById('wa-tpl-buttons').innerHTML = WA_TEMPLATES.map(
    (tpl) => `<button type="button" onclick="selectWaTemplate('${tpl.id}')" class="p-3 rounded-2xl border text-left transition-all ${
      selectedWaTpl === tpl.id ? 'bg-emerald-50 border-emerald-500 ring-1 ring-emerald-500' : 'bg-slate-50 border-slate-200 hover:bg-emerald-50/40'
    }">
      <p class="font-black text-slate-800">${esc(tpl.label)}</p>
      <p class="text-[10px] text-slate-500 mt-0.5">${esc(tpl.desc)}</p>
    </button>`
  ).join('');
  const current = WA_TEMPLATES.find((t) => t.id === selectedWaTpl) || WA_TEMPLATES[0];
  document.getElementById('wa-message').value = current.build(lead);
}

function selectWaTemplate(tplId) {
  const leadId = Number(document.getElementById('wa-lead-id').value);
  const lead = leadsData.find((l) => l.id === leadId);
  if (!lead) return;
  selectedWaTpl = tplId;
  renderWaTemplates(lead);
}

async function sendWhatsAppNow() {
  const leadId = Number(document.getElementById('wa-lead-id').value);
  const lead = leadsData.find((l) => l.id === leadId);
  if (!lead) return;
  const ph = formatMxPhone(lead.telefono);
  if (!ph.e164) return alert('Teléfono inválido');
  const text = document.getElementById('wa-message').value;
  window.open(`https://wa.me/${ph.e164}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');

  if (document.getElementById('wa-autolog').checked) {
    const label = WA_TEMPLATES.find((t) => t.id === selectedWaTpl)?.label || 'WhatsApp';
    await apiFetch(`/api/crm/leads/${leadId}/interacciones`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tipo: 'WhatsApp',
        resultado: `${label}: ${text.slice(0, 120)}${text.length > 120 ? '...' : ''}`,
      }),
    });
    await loadAllData();
  }
  closeModal('wa-modal');
}

function openLeadModal(leadId) {
  const l = leadId ? leadsData.find((x) => x.id === leadId) : null;
  document.getElementById('lead-modal-title').textContent = l ? 'Editar Lead Dental' : 'Nuevo Lead Dental';
  document.getElementById('ld-id').value = l ? l.id : '';
  document.getElementById('ld-clinica').value = l ? l.clinica_nombre : '';
  document.getElementById('ld-doctor').value = l ? (l.doctor_nombre || '') : '';
  document.getElementById('ld-tel').value = l ? (l.telefono || '') : '';
  document.getElementById('ld-email').value = l ? (l.email || '') : '';
  document.getElementById('ld-zona').value = l ? (l.zona || '') : '';
  document.getElementById('ld-sistema').value = l ? (l.sistema_actual || '') : '';
  document.getElementById('ld-dir').value = l ? (l.direccion || '') : '';
  document.getElementById('ld-notas').value = l ? (l.notas_generales || '') : '';
  document.getElementById('ld-prioridad').value = l ? (l.prioridad || 'Media') : 'Media';
  document.getElementById('ld-proxima').value = l?.proxima_accion ? String(l.proxima_accion).replace(' ', 'T').slice(0, 16) : '';
  document.getElementById('ld-web').value = l ? (l.pagina_web || '') : '';

  const curStatus = l ? l.estatus : 'Nuevo';
  document.getElementById('ld-estatus').innerHTML = STATUS_OPTIONS.map(
    (s) => `<option value="${esc(s)}" ${s === curStatus ? 'selected' : ''}>${esc(s)}</option>`
  ).join('');
  document.getElementById('lead-modal').classList.remove('hidden');
}

async function saveLead(e) {
  e.preventDefault();
  const id = document.getElementById('ld-id').value;
  const payload = {
    clinica_nombre: document.getElementById('ld-clinica').value,
    doctor_nombre: document.getElementById('ld-doctor').value,
    telefono: document.getElementById('ld-tel').value,
    email: document.getElementById('ld-email').value,
    zona: document.getElementById('ld-zona').value,
    sistema_actual: document.getElementById('ld-sistema').value,
    estatus: document.getElementById('ld-estatus').value,
    prioridad: document.getElementById('ld-prioridad').value,
    direccion: document.getElementById('ld-dir').value,
    proxima_accion: document.getElementById('ld-proxima').value || null,
    notas_generales: document.getElementById('ld-notas').value,
    pagina_web: document.getElementById('ld-web').value,
  };
  const res = await apiFetch(id ? `/api/crm/leads/${id}` : '/api/crm/leads', {
    method: id ? 'PUT' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return alert(data.error || 'Error guardando prospecto');
  closeModal('lead-modal');
  await loadAllData();
}

function openCsvModal() {
  document.getElementById('csv-result').classList.add('hidden');
  document.getElementById('csv-file-input').value = '';
  document.getElementById('csv-modal').classList.remove('hidden');
}

async function downloadCsvTemplate() {
  const res = await apiFetch('/api/crm/leads/template');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'crm_leads_plantilla.csv';
  document.body.appendChild(a);
  a.click();
  URL.revokeObjectURL(url);
  a.remove();
}

async function exportLeadsCsv() {
  const res = await apiFetch('/api/crm/leads/export');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `crm_leads_${getLocalTodayYmd()}.csv`;
  document.body.appendChild(a);
  a.click();
  URL.revokeObjectURL(url);
  a.remove();
}

async function handleCsvUpload(e) {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  const csvText = await file.text();
  const res = await apiFetch('/api/crm/leads/import', {
    method: 'POST',
    headers: { 'Content-Type': 'text/csv; charset=utf-8' },
    body: csvText,
  });
  const data = await res.json().catch(() => ({}));
  const box = document.getElementById('csv-result');
  box.classList.remove('hidden');

  if (!res.ok) {
    box.innerHTML = `<div class="p-3 bg-rose-50 border border-rose-200 rounded-xl text-rose-700 font-bold">${esc(data.error || 'Error al importar CSV')}</div>`;
    return;
  }

  box.innerHTML = `
    <div class="p-4 bg-emerald-50 border border-emerald-200 rounded-2xl space-y-2">
      <p class="font-black text-emerald-800">Importación completada:</p>
      <div class="grid grid-cols-3 gap-2 text-center">
        <div class="bg-white p-2 rounded-xl border border-emerald-100"><strong class="text-lg text-emerald-600 block">${data.insertados}</strong><span class="text-[10px] font-bold text-slate-500">Insertados</span></div>
        <div class="bg-white p-2 rounded-xl border border-amber-100"><strong class="text-lg text-amber-600 block">${data.omitidos_duplicados}</strong><span class="text-[10px] font-bold text-slate-500">Duplicados</span></div>
        <div class="bg-white p-2 rounded-xl border border-rose-100"><strong class="text-lg text-rose-600 block">${(data.errores || []).length}</strong><span class="text-[10px] font-bold text-slate-500">Errores</span></div>
      </div>
      ${(data.errores || []).length ? `<div class="max-h-24 overflow-y-auto bg-white p-2 rounded-xl border border-rose-200 text-rose-700">${data.errores.map((er) => `<div>Fila ${er.fila}: ${esc(er.motivo)}</div>`).join('')}</div>` : ''}
    </div>
  `;
  await loadAllData();
}

async function openHistoryDrawer(leadId) {
  document.getElementById('history-drawer').classList.remove('hidden');
  document.getElementById('hd-body').innerHTML = '<p class="text-slate-400 text-center py-8">Cargando historial...</p>';
  const res = await apiFetch(`/api/crm/leads/${leadId}`);
  const detail = await res.json();
  document.getElementById('hd-title').textContent = detail.clinica_nombre;

  const ph = formatMxPhone(detail.telefono);
  const badge = STATUS_BADGE_MAP[detail.estatus] || 'bg-slate-100 text-slate-700 border-slate-200';
  document.getElementById('hd-body').innerHTML = `
    <div class="bg-[#f0f9fa] border border-cyan-200 rounded-2xl p-4 space-y-2">
      <div class="flex items-center justify-between gap-2">
        <span class="px-2.5 py-0.5 rounded-full border font-bold text-[11px] ${badge}">${esc(detail.estatus)}</span>
        <div class="flex items-center space-x-2">
          <button type="button" onclick="closeHistoryDrawer(); openLeadModal(${detail.id});" class="font-bold text-cyan-700 hover:underline">Editar</button>
          <button type="button" onclick="deleteLead(${detail.id})" class="font-bold text-rose-600 hover:underline">Eliminar</button>
        </div>
      </div>
      <p class="font-black text-slate-800">${esc(detail.doctor_nombre || 'Sin doctor')}</p>
      <p class="font-mono font-bold text-[#0f4c5c]">${esc(ph.display || detail.telefono)} ${detail.zona ? '• ' + esc(detail.zona) : ''}</p>
      ${detail.email ? `<p class="text-slate-600">${esc(detail.email)}</p>` : ''}
      ${detail.notas_generales ? `<p class="bg-white p-2.5 rounded-xl border border-cyan-100 text-slate-600">${esc(detail.notas_generales)}</p>` : ''}
      <button type="button" onclick="closeHistoryDrawer(); convertLeadToLicense(${detail.id});"
        class="w-full py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl mt-2">
        🔑 Convertir a Cliente y Emitir Licencia Ed25519
      </button>
    </div>

    <form onsubmit="addDrawerInteraction(event, ${detail.id})" class="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
      <p class="text-[10px] font-black uppercase text-slate-400">Registrar Interacción</p>
      <div id="hd-types" class="flex flex-wrap gap-1.5">
        ${INTERACTION_TYPES.map((t) => `<button type="button" onclick="selectHistoryType('${t}', ${detail.id})" class="hd-type-btn px-2.5 py-1 rounded-lg font-bold border ${historySelectedType === t ? 'bg-[#0f4c5c] text-white border-[#0f4c5c]' : 'bg-white text-slate-600 border-slate-200'}">${t}</button>`).join('')}
      </div>
      <textarea id="hd-res" rows="2" required placeholder="Describe lo acordado..." class="w-full p-2.5 bg-white border border-slate-200 rounded-xl"></textarea>
      <div class="flex justify-end">
        <button type="submit" class="px-4 py-1.5 bg-[#0077b6] text-white font-bold rounded-xl">+ Registrar</button>
      </div>
    </form>

    <div class="space-y-2">
      <h4 class="text-[10px] font-black uppercase text-slate-400">Historial de Interacciones (${(detail.interacciones || []).length})</h4>
      ${(detail.interacciones || []).length === 0
        ? '<p class="text-center py-6 bg-slate-50 rounded-2xl border border-dashed border-slate-200 text-slate-400">Sin interacciones aún.</p>'
        : detail.interacciones
            .map(
              (i) => `<div class="p-3 bg-white border border-slate-200 rounded-2xl space-y-1">
                <div class="flex justify-between text-[11px]">
                  <strong class="text-[#0077b6]">${esc(i.tipo)}</strong>
                  <span class="text-slate-400">${esc(formatShortDate(i.fecha))}</span>
                </div>
                <p class="text-slate-700">${esc(i.resultado)}</p>
              </div>`
            )
            .join('')}
    </div>
  `;
}

function selectHistoryType(t) {
  historySelectedType = t;
  document.querySelectorAll('.hd-type-btn').forEach((btn) => {
    const active = btn.textContent === t;
    btn.className = active
      ? 'hd-type-btn px-2.5 py-1 rounded-lg font-bold border bg-[#0f4c5c] text-white border-[#0f4c5c]'
      : 'hd-type-btn px-2.5 py-1 rounded-lg font-bold border bg-white text-slate-600 border-slate-200';
  });
}

async function addDrawerInteraction(e, leadId) {
  e.preventDefault();
  const resultado = document.getElementById('hd-res').value.trim();
  if (!resultado) return;
  await apiFetch(`/api/crm/leads/${leadId}/interacciones`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tipo: historySelectedType, resultado }),
  });
  await openHistoryDrawer(leadId);
  await loadAllData();
}

async function deleteLead(leadId) {
  if (!confirm('¿Eliminar este prospecto y todo su historial?')) return;
  await apiFetch(`/api/crm/leads/${leadId}`, { method: 'DELETE' });
  closeHistoryDrawer();
  await loadAllData();
}

function closeHistoryDrawer() {
  document.getElementById('history-drawer').classList.add('hidden');
}

async function convertLeadToLicense(leadId) {
  const res = await apiFetch(`/api/crm/leads/${leadId}/convertir`, { method: 'POST' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return alert(data.error || 'Error al convertir prospecto');
  await loadAllData();
  switchTab('clientes');
  openLicenseModal(data.cliente.id);
}

// ============================================================================
// CLIENTES Y LICENCIAS Ed25519
// ============================================================================
function setClientFilter(f) {
  clientFilter = f;
  document.querySelectorAll('.filter-btn').forEach((b) => {
    const active = b.dataset.filter === f;
    b.className = active
      ? 'filter-btn px-3 py-1.5 rounded-lg font-bold bg-cyan-100 text-cyan-900'
      : 'filter-btn px-3 py-1.5 rounded-lg font-bold bg-white border border-slate-200 text-slate-600';
  });
  renderClientes();
}

function badgeForEstado(estado, dias) {
  if (estado === 'VIGENTE') return `<span class="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-black text-[10px]">🟢 Vigente (${dias === 9999 ? '∞' : dias + 'd'})</span>`;
  if (estado === 'POR_VENCER') return `<span class="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-black text-[10px]">🟡 Por vencer (${dias}d)</span>`;
  if (estado === 'VENCIDA') return `<span class="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-black text-[10px]">🔴 Vencida</span>`;
  return `<span class="px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-bold text-[10px]">Sin licencia</span>`;
}

function renderClientes() {
  const q = (document.getElementById('search-input').value || '').toLowerCase();
  const filtered = (crmData.clientes || []).filter((c) => {
    if (clientFilter !== 'ALL' && c.estado_licencia !== clientFilter) return false;
    if (!q) return true;
    return [c.nombre_clinica, c.doctor_titular, c.email, c.ultimo_codigo, c.ciudad].some((v) =>
      String(v || '').toLowerCase().includes(q)
    );
  });

  const tbody = document.getElementById('clientes-tbody');
  const mobile = document.getElementById('clientes-mobile-cards');
  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" class="py-10 text-center text-slate-400">No hay clientes registrados para este filtro.</td></tr>`;
    mobile.innerHTML = `<div class="bg-white rounded-2xl border border-dashed border-cyan-300 p-8 text-center text-xs text-slate-500">No hay clientes registrados para este filtro.</div>`;
    return;
  }

  tbody.innerHTML = filtered
    .map(
      (c) => `
      <tr class="hover:bg-cyan-50/30">
        <td class="py-3 px-4">
          <div class="font-black text-slate-900">${esc(c.nombre_clinica)}</div>
          <div class="text-[11px] text-slate-500">🩺 ${esc(c.doctor_titular)} ${c.ciudad ? '• ' + esc(c.ciudad) : ''}</div>
        </td>
        <td class="py-3 px-4 text-slate-600">
          <div>${esc(c.email || '—')}</div>
          <div class="text-[11px] text-slate-400">${esc(c.telefono || '')}</div>
        </td>
        <td class="py-3 px-4">
          ${c.ultimo_codigo ? `<span class="font-mono font-bold text-cyan-800 bg-cyan-50 px-2 py-0.5 rounded">${esc(c.ultimo_codigo)}</span> <span class="text-[11px] text-slate-500">(${esc(c.ultimo_tipo)})</span>` : '<span class="text-slate-400">—</span>'}
          ${c.ultima_expiracion ? `<div class="text-[11px] text-slate-400 mt-0.5">Vence: ${esc(c.ultima_expiracion)}</div>` : ''}
        </td>
        <td class="py-3 px-4">${badgeForEstado(c.estado_licencia, c.dias_restantes)}</td>
        <td class="py-3 px-4 text-right space-x-1 whitespace-nowrap">
          <button type="button" onclick="openLicenseModal(${c.id})" class="px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-lg text-[11px]">🔑 Emitir</button>
          ${c.ultimo_token ? `<button type="button" onclick="showClientLastToken(${c.id})" class="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold rounded-lg text-[11px]">Ver Clave</button>` : ''}
          <button type="button" onclick="openClientModal(${c.id})" class="px-2.5 py-1.5 bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold rounded-lg text-[11px]">Editar</button>
        </td>
      </tr>`
    )
    .join('');

  mobile.innerHTML = filtered
    .map((c) => {
      const ph = formatMxPhone(c.telefono);
      return `
      <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-2.5">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <h3 class="text-sm font-black text-slate-900 truncate">${esc(c.nombre_clinica)}</h3>
            <p class="text-xs text-slate-600 font-semibold">🩺 ${esc(c.doctor_titular)} ${c.ciudad ? '• ' + esc(c.ciudad) : ''}</p>
          </div>
          <div class="shrink-0">${badgeForEstado(c.estado_licencia, c.dias_restantes)}</div>
        </div>
        <div class="text-[11px] text-slate-600 space-y-0.5">
          ${c.email ? `<div class="truncate">✉️ ${esc(c.email)}</div>` : ''}
          ${ph.display ? `<div>📞 <a href="${ph.e164 ? `tel:+${ph.e164}` : '#'}" class="font-mono font-bold text-[#0f4c5c] underline">${esc(ph.display)}</a></div>` : ''}
          ${c.ultimo_codigo ? `<div>🔑 <span class="font-mono font-bold text-cyan-800">${esc(c.ultimo_codigo)}</span> (${esc(c.ultimo_tipo)}) • Vence ${esc(c.ultima_expiracion || '—')}</div>` : ''}
        </div>
        <div class="grid ${c.ultimo_token ? 'grid-cols-3' : 'grid-cols-2'} gap-2 pt-1 text-xs">
          <button type="button" onclick="openLicenseModal(${c.id})" class="py-2 bg-emerald-600 text-white font-black rounded-xl">🔑 Emitir</button>
          ${c.ultimo_token ? `<button type="button" onclick="showClientLastToken(${c.id})" class="py-2 bg-slate-100 text-slate-800 font-bold rounded-xl">Ver Clave</button>` : ''}
          <button type="button" onclick="openClientModal(${c.id})" class="py-2 bg-white border border-slate-200 text-slate-700 font-bold rounded-xl">Editar</button>
        </div>
      </div>`;
    })
    .join('');
}

function renderHistorial() {
  const tbody = document.getElementById('historial-tbody');
  const mobile = document.getElementById('historial-mobile-cards');
  if (!crmData.licencias || crmData.licencias.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="py-10 text-center text-slate-400">Aún no se han emitido licencias.</td></tr>`;
    mobile.innerHTML = `<div class="bg-white rounded-2xl border border-dashed border-cyan-300 p-8 text-center text-xs text-slate-500">Aún no se han emitido licencias.</div>`;
    return;
  }
  tbody.innerHTML = crmData.licencias
    .map(
      (l) => `
      <tr class="hover:bg-cyan-50/30">
        <td class="py-3 px-4 font-mono font-bold text-cyan-800">${esc(l.codigo)}</td>
        <td class="py-3 px-4">
          <div class="font-bold text-slate-900">${esc(l.nombre_clinica)}</div>
          <div class="text-[11px] text-slate-500">${esc(l.doctor_titular)}</div>
        </td>
        <td class="py-3 px-4">
          <span class="font-bold">${esc(l.tipo)}</span>
          <div class="text-[11px] text-slate-500">${l.sucursales_max} suc. • ${l.max_medicos} méd.</div>
        </td>
        <td class="py-3 px-4">
          <div class="font-bold text-slate-800">$${Number(l.monto_mxn || 0).toLocaleString('es-MX')} MXN</div>
          <div class="text-[11px] text-slate-500">${esc(l.metodo_pago)} ${l.referencia_pago ? '(' + esc(l.referencia_pago) + ')' : ''}</div>
        </td>
        <td class="py-3 px-4">
          <div>${badgeForEstado(l.estado_vigencia, l.dias_restantes)}</div>
          <div class="text-[10px] text-slate-400 mt-0.5">${esc(l.fecha_emision)} → ${esc(l.fecha_expiracion)}</div>
        </td>
        <td class="py-3 px-4 text-right">
          <button type="button" onclick="showLicenseById(${l.id})" class="px-2.5 py-1.5 bg-slate-900 hover:bg-slate-700 text-white font-bold rounded-lg text-[11px]">Copiar Clave</button>
        </td>
      </tr>`
    )
    .join('');

  mobile.innerHTML = crmData.licencias
    .map(
      (l) => `
      <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-xs space-y-2">
        <div class="flex items-start justify-between gap-2">
          <div class="min-w-0">
            <span class="font-mono font-black text-xs text-cyan-800">${esc(l.codigo)}</span>
            <h3 class="text-sm font-black text-slate-900 truncate">${esc(l.nombre_clinica)}</h3>
            <p class="text-[11px] text-slate-500">${esc(l.doctor_titular)}</p>
          </div>
          <div class="shrink-0">${badgeForEstado(l.estado_vigencia, l.dias_restantes)}</div>
        </div>
        <div class="flex flex-wrap items-center justify-between gap-2 text-xs bg-[#f0f9fa] p-2.5 rounded-xl">
          <span><strong>${esc(l.tipo)}</strong> (${l.sucursales_max} suc. • ${l.max_medicos} méd.)</span>
          <strong class="text-emerald-700">$${Number(l.monto_mxn || 0).toLocaleString('es-MX')} MXN</strong>
        </div>
        <div class="flex items-center justify-between gap-2 pt-1 text-[11px] text-slate-500">
          <span>${esc(l.fecha_emision)} → ${esc(l.fecha_expiracion)}</span>
          <button type="button" onclick="showLicenseById(${l.id})" class="px-3 py-1.5 bg-slate-900 text-white font-bold rounded-xl text-xs">Copiar Clave</button>
        </div>
      </div>`
    )
    .join('');
}

function openClientModal(id) {
  const c = id ? crmData.clientes.find((x) => x.id === id) : null;
  document.getElementById('client-modal-title').textContent = c ? 'Editar Cliente' : 'Registrar Nuevo Cliente';
  document.getElementById('c-id').value = c ? c.id : '';
  document.getElementById('c-clinica').value = c ? c.nombre_clinica : '';
  document.getElementById('c-doctor').value = c ? c.doctor_titular : '';
  document.getElementById('c-email').value = c ? c.email || '' : '';
  document.getElementById('c-tel').value = c ? c.telefono || '' : '';
  document.getElementById('c-ciudad').value = c ? c.ciudad || '' : '';
  document.getElementById('c-rfc').value = c ? c.rfc || '' : '';
  document.getElementById('c-notas').value = c ? c.notas || '' : '';
  document.getElementById('client-modal').classList.remove('hidden');
}

async function saveClient(e) {
  e.preventDefault();
  const id = document.getElementById('c-id').value;
  const payload = {
    nombre_clinica: document.getElementById('c-clinica').value,
    doctor_titular: document.getElementById('c-doctor').value,
    email: document.getElementById('c-email').value,
    telefono: document.getElementById('c-tel').value,
    ciudad: document.getElementById('c-ciudad').value,
    rfc: document.getElementById('c-rfc').value,
    notas: document.getElementById('c-notas').value,
  };
  const res = await apiFetch(id ? `/api/crm/clientes/${id}` : '/api/crm/clientes', {
    method: id ? 'PUT' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) return alert('Error al guardar cliente');
  closeModal('client-modal');
  await loadAllData();
}

function onPlanChange() {
  const t = document.getElementById('l-tipo').value;
  if (t === 'DEMO') { document.getElementById('l-dias').value = 14; document.getElementById('l-monto').value = 0; }
  else if (t === 'MENSUAL') { document.getElementById('l-dias').value = 30; document.getElementById('l-monto').value = 1500; }
  else if (t === 'SEMESTRAL') { document.getElementById('l-dias').value = 180; document.getElementById('l-monto').value = 7650; }
  else if (t === 'ANUAL') { document.getElementById('l-dias').value = 365; document.getElementById('l-monto').value = 13500; }
  else if (t === 'VITALICIA') { document.getElementById('l-dias').value = 36500; document.getElementById('l-monto').value = 29900; }
}

function openLicenseModal(clienteId) {
  const c = crmData.clientes.find((x) => x.id === clienteId);
  if (!c) return;
  document.getElementById('l-cliente-id').value = c.id;
  document.getElementById('l-cliente-label').textContent = `${c.nombre_clinica} — ${c.doctor_titular}`;
  document.getElementById('l-ref').value = '';
  document.getElementById('license-modal').classList.remove('hidden');
}

async function issueLicense(e) {
  e.preventDefault();
  const payload = {
    cliente_id: Number(document.getElementById('l-cliente-id').value),
    tipo: document.getElementById('l-tipo').value,
    dias: Number(document.getElementById('l-dias').value),
    sucursales_max: Number(document.getElementById('l-sucursales').value),
    max_medicos: Number(document.getElementById('l-medicos').value),
    addon_multi_medicos: document.getElementById('l-multi').checked,
    monto_mxn: Number(document.getElementById('l-monto').value),
    metodo_pago: document.getElementById('l-metodo').value,
    referencia_pago: document.getElementById('l-ref').value,
  };
  const res = await apiFetch('/api/crm/licencias/emitir', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) return alert(data.error || 'Error emitiendo licencia');
  closeModal('license-modal');
  await loadAllData();
  openTokenModal({
    clinica: data.cliente.nombre_clinica,
    codigo: data.codigo,
    tipo: data.tipo,
    exp: data.fecha_expiracion,
    token: data.token,
  });
}

function showClientLastToken(clienteId) {
  const c = crmData.clientes.find((x) => x.id === clienteId);
  if (!c || !c.ultimo_token) return;
  openTokenModal({ clinica: c.nombre_clinica, codigo: c.ultimo_codigo, tipo: c.ultimo_tipo, exp: c.ultima_expiracion, token: c.ultimo_token });
}

function showLicenseById(id) {
  const l = crmData.licencias.find((x) => x.id === id);
  if (!l) return;
  openTokenModal({ clinica: l.nombre_clinica, codigo: l.codigo, tipo: l.tipo, exp: l.fecha_expiracion, token: l.token });
}

function openTokenModal(ctx) {
  activeTokenContext = ctx;
  document.getElementById('t-info').textContent = `${ctx.clinica} • Código: ${ctx.codigo} • Plan: ${ctx.tipo} • Vence: ${ctx.exp}`;
  document.getElementById('t-token').value = ctx.token;
  document.getElementById('token-modal').classList.remove('hidden');
}

async function copyTokenOnly() {
  await navigator.clipboard.writeText(activeTokenContext.token);
  alert('✔ Clave copiada al portapapeles.');
}

async function copyWhatsAppLicenseMessage() {
  const c = activeTokenContext;
  const msg = `¡Hola! Te compartimos la licencia oficial de *KoneneKoh Smile Maker* para *${c.clinica}*:\n\n• Código: ${c.codigo}\n• Plan: ${c.tipo}\n• Vigencia hasta: ${c.exp}\n\nPara activarla, entra a *Administración > Licencia > Activar Clave* y pega el siguiente código:\n\n${c.token}`;
  await navigator.clipboard.writeText(msg);
  alert('✔ Mensaje listo para pegar en WhatsApp.');
}

async function verifyToken() {
  const token = document.getElementById('verify-token-input').value.trim();
  const res = await apiFetch('/api/crm/licencias/verificar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  const data = await res.json();
  const pre = document.getElementById('verify-result');
  pre.classList.remove('hidden');
  pre.textContent = JSON.stringify(data, null, 2);
}

async function downloadCrmBackup() {
  const res = await apiFetch('/api/crm/backup');
  if (!res.ok) return alert('No se pudo descargar el respaldo');
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `konenekoh-vendor-crm-${getLocalTodayYmd()}.db`;
  document.body.appendChild(a);
  a.click();
  URL.revokeObjectURL(url);
  a.remove();
}

// ============================================================================
// CONTROL DE CAMBIOS Y VERSIONES DE ACTUALIZACIÓN
// ============================================================================
const CHG_CANAL_BADGE = {
  desarrollo: 'bg-amber-50 text-amber-800 border-amber-200',
  pruebas: 'bg-indigo-50 text-indigo-800 border-indigo-200',
  estable: 'bg-emerald-50 text-emerald-800 border-emerald-200',
};

const CHG_ESTADO_BADGE = {
  'En desarrollo': 'bg-slate-100 text-slate-700 border-slate-200',
  'En pruebas': 'bg-indigo-100 text-indigo-800 border-indigo-200',
  Publicado: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  Archivado: 'bg-slate-100 text-slate-400 border-slate-200',
};

function renderChangelog() {
  document.getElementById('chg-code-version').textContent = `v${changelogData.currentCodeVersion || '2.5.2'}`;
  const pr = changelogData.liveFeeds?.pruebas;
  const es = changelogData.liveFeeds?.estable;

  document.getElementById('chg-feed-pruebas').textContent = pr ? `v${pr.version} (${pr.releaseDate})` : 'Sin paquete aún';
  document.getElementById('chg-feed-pruebas-sub').textContent = pr
    ? `${pr.bundleFileName} (${(pr.sizeBytes / (1024 * 1024)).toFixed(2)} MB)`
    : 'Genera con: npm run package:update -- --channel pruebas';

  document.getElementById('chg-feed-estable').textContent = es ? `v${es.version} (${es.releaseDate})` : 'Sin paquete aún';
  document.getElementById('chg-feed-estable-sub').textContent = es
    ? `${es.bundleFileName} (${(es.sizeBytes / (1024 * 1024)).toFixed(2)} MB)`
    : 'Genera con: npm run package:update -- --channel estable';

  const q = (document.getElementById('chg-search').value || '').trim().toLowerCase();
  const canalF = document.getElementById('chg-filter-canal').value;
  const estadoF = document.getElementById('chg-filter-estado').value;

  const list = (changelogData.items || []).filter((item) => {
    if (canalF !== 'Todos' && item.canal !== canalF) return false;
    if (estadoF !== 'Todos' && item.estado !== estadoF) return false;
    if (!q) return true;
    return [item.version, item.titulo, item.descripcion, item.archivos_afectados].some((v) =>
      String(v || '').toLowerCase().includes(q)
    );
  });

  const container = document.getElementById('chg-list');
  if (list.length === 0) {
    container.innerHTML = `<div class="bg-white rounded-3xl border border-dashed border-cyan-300 p-8 text-center text-xs text-slate-500">No hay registros de cambios que coincidan.</div>`;
    return;
  }

  container.innerHTML = list
    .map((item) => {
      const canalCls = CHG_CANAL_BADGE[item.canal] || CHG_CANAL_BADGE.desarrollo;
      const estadoCls = CHG_ESTADO_BADGE[item.estado] || CHG_ESTADO_BADGE['En desarrollo'];
      return `
      <div class="bg-white rounded-3xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-2.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex flex-wrap items-center gap-2">
            <span class="px-2.5 py-0.5 rounded-lg bg-[#0f4c5c] text-white font-mono font-black text-xs">v${esc(item.version)}</span>
            <span class="px-2.5 py-0.5 rounded-full border text-[10px] font-black uppercase ${canalCls}">${esc(item.canal)}</span>
            <span class="px-2.5 py-0.5 rounded-full border text-[10px] font-bold ${estadoCls}">${esc(item.estado)}</span>
            <span class="px-2 py-0.5 rounded-md bg-cyan-50 text-cyan-800 border border-cyan-200 text-[10px] font-bold">${esc(item.tipo_cambio)}</span>
            ${item.migracion_segura ? '<span class="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold">🛡️ BD Protegida</span>' : ''}
          </div>
          <div class="flex flex-wrap items-center gap-1.5 text-[11px]">
            ${item.estado !== 'En pruebas' ? `<button type="button" onclick="promoteChangelog(${item.id}, 'pruebas', 'En pruebas')" class="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-800 font-bold rounded-lg border border-indigo-200">Pasar a Pruebas</button>` : ''}
            ${item.estado !== 'Publicado' ? `<button type="button" onclick="promoteChangelog(${item.id}, 'estable', 'Publicado')" class="px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold rounded-lg border border-emerald-200">Marcar Publicado</button>` : ''}
            <button type="button" onclick="openChangelogModal(${item.id})" class="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg">Editar</button>
            <button type="button" onclick="deleteChangelogEntry(${item.id})" class="px-2 py-1 text-rose-600 hover:bg-rose-50 font-bold rounded-lg">Eliminar</button>
          </div>
        </div>
        <h3 class="text-sm font-black text-slate-800">${esc(item.titulo)}</h3>
        ${item.descripcion ? `<p class="text-xs text-slate-600 leading-relaxed">${esc(item.descripcion)}</p>` : ''}
        <div class="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 pt-1 text-[11px] text-slate-500">
          ${item.archivos_afectados ? `<span class="break-words"><strong>Archivos:</strong> <code class="bg-slate-100 px-1.5 py-0.5 rounded break-all">${esc(item.archivos_afectados)}</code></span>` : '<span></span>'}
          <span>${esc(item.notas_despliegue || '')}</span>
        </div>
      </div>`;
    })
    .join('');
}

function openChangelogModal(id) {
  const item = id ? (changelogData.items || []).find((x) => x.id === id) : null;
  document.getElementById('chg-modal-title').textContent = item ? 'Editar Registro de Cambio' : 'Registrar Cambio / Actualización';
  document.getElementById('chg-id').value = item ? item.id : '';
  document.getElementById('chg-version').value = item ? item.version : changelogData.currentCodeVersion || '2.5.3';
  document.getElementById('chg-canal').value = item ? item.canal : 'pruebas';
  document.getElementById('chg-tipo').value = item ? item.tipo_cambio : 'Nueva función';
  document.getElementById('chg-titulo').value = item ? item.titulo : '';
  document.getElementById('chg-desc').value = item ? item.descripcion || '' : '';
  document.getElementById('chg-files').value = item ? item.archivos_afectados || '' : '';
  document.getElementById('chg-estado').value = item ? item.estado : 'En desarrollo';
  document.getElementById('chg-notas').value = item ? item.notas_despliegue || '' : 'Sin impacto en konenekoh.db (migración aditiva)';
  document.getElementById('chg-segura').checked = item ? Boolean(item.migracion_segura) : true;
  document.getElementById('changelog-modal').classList.remove('hidden');
}

async function saveChangelogEntry(e) {
  e.preventDefault();
  const id = document.getElementById('chg-id').value;
  const payload = {
    version: document.getElementById('chg-version').value,
    canal: document.getElementById('chg-canal').value,
    tipo_cambio: document.getElementById('chg-tipo').value,
    titulo: document.getElementById('chg-titulo').value,
    descripcion: document.getElementById('chg-desc').value,
    archivos_afectados: document.getElementById('chg-files').value,
    estado: document.getElementById('chg-estado').value,
    notas_despliegue: document.getElementById('chg-notas').value,
    migracion_segura: document.getElementById('chg-segura').checked,
  };
  const res = await apiFetch(id ? `/api/crm/changelog/${id}` : '/api/crm/changelog', {
    method: id ? 'PUT' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return alert(data.error || 'No se pudo guardar el registro.');
  closeModal('changelog-modal');
  await loadAllData();
}

async function promoteChangelog(id, canal, estado) {
  await apiFetch(`/api/crm/changelog/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ canal, estado }),
  });
  await loadAllData();
}

let placesResultsCache = [];

function openPlacesModal() {
  document.getElementById('places-error').classList.add('hidden');
  document.getElementById('places-modal').classList.remove('hidden');
}

function setPlacesZone(zona) {
  document.getElementById('places-zona').value = zona;
}

async function searchPlaces(e) {
  if (e) e.preventDefault();
  const zona = document.getElementById('places-zona').value.trim();
  const query = document.getElementById('places-query').value.trim() || 'clínica dental';
  const errEl = document.getElementById('places-error');
  const emptyEl = document.getElementById('places-empty');
  const wrapEl = document.getElementById('places-table-wrap');
  const btn = document.getElementById('places-search-btn');

  errEl.classList.add('hidden');
  btn.disabled = true;
  btn.textContent = 'Buscando...';

  try {
    const res = await apiFetch('/api/crm/buscar-prospectos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ zona, query }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      errEl.textContent = data.error || 'Error al buscar prospectos.';
      errEl.classList.remove('hidden');
      wrapEl.classList.add('hidden');
      emptyEl.classList.add('hidden');
      return;
    }

    placesResultsCache = Array.isArray(data.results) ? data.results : [];
    if (placesResultsCache.length === 0) {
      wrapEl.classList.add('hidden');
      emptyEl.textContent = `No se encontraron resultados para "${query}" en "${zona}".`;
      emptyEl.classList.remove('hidden');
      return;
    }

    emptyEl.classList.add('hidden');
    wrapEl.classList.remove('hidden');
    renderPlacesResults();
  } catch (err) {
    errEl.textContent = err.message || 'Error de conexión al buscar prospectos.';
    errEl.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<svg class="w-3.5 h-3.5 shrink-0" fill="none" stroke="currentColor" stroke-width="2.5" viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><path stroke-linecap="round" d="m21 21-4.3-4.3"/></svg><span>Buscar</span>`;
  }
}

function renderPlacesResults() {
  const tbody = document.getElementById('places-tbody');
  tbody.innerHTML = placesResultsCache
    .map((p, idx) => {
      const ratingHtml = p.rating
        ? `<span class="inline-flex items-center px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 font-bold">★ ${esc(p.rating)} (${esc(p.user_ratings_total || 0)})</span>`
        : `<span class="text-slate-400">Sin reseñas</span>`;

      let actionHtml = '';
      if (p._added) {
        actionHtml = `<span class="inline-flex items-center px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 font-black">✓ Agregado</span>`;
      } else if (p.yaExiste) {
        actionHtml = `<span class="inline-flex items-center px-3 py-1.5 rounded-xl bg-slate-100 text-slate-600 border border-slate-300 font-black">Ya en CRM</span>`;
      } else if (!p.telefono) {
        actionHtml = `<button type="button" disabled class="px-3 py-1.5 rounded-xl bg-slate-100 text-slate-400 font-bold cursor-not-allowed">Sin teléfono</button>`;
      } else {
        actionHtml = `<button type="button" onclick="addPlaceLead(${idx}, this)" class="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black shadow-2xs transition-all">+ Añadir a Leads</button>`;
      }

      const webUrl = normalizeWebsiteUrl(p.pagina_web);
      const webHtml = webUrl
        ? `<a href="${esc(webUrl)}" target="_blank" rel="noopener noreferrer" class="inline-flex items-center space-x-1 px-2.5 py-1 rounded-xl bg-cyan-50 hover:bg-cyan-100 text-cyan-800 border border-cyan-200 font-bold whitespace-nowrap"><span>🌐 Visitar</span><span>↗</span></a>`
        : `<span class="text-slate-400">Sin web</span>`;

      return `
        <tr class="hover:bg-cyan-50/30">
          <td class="py-3 px-3.5 font-black text-slate-900">${esc(p.clinica_nombre)}</td>
          <td class="py-3 px-3 text-slate-600 max-w-xs">${esc(p.direccion || 'Sin dirección')}</td>
          <td class="py-3 px-3 font-mono font-bold text-slate-800">${esc(p.telefono || 'Sin teléfono')}</td>
          <td class="py-3 px-3">${webHtml}</td>
          <td class="py-3 px-3">${ratingHtml}</td>
          <td class="py-3 px-3.5 text-right whitespace-nowrap">${actionHtml}</td>
        </tr>
      `;
    })
    .join('');
}

async function addPlaceLead(idx, btnEl) {
  const place = placesResultsCache[idx];
  if (!place || !place.telefono) return;
  const zona = document.getElementById('places-zona').value.trim();

  if (btnEl) {
    btnEl.disabled = true;
    btnEl.textContent = 'Guardando...';
  }

  try {
    const res = await apiFetch('/api/crm/leads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        clinica_nombre: place.clinica_nombre,
        direccion: place.direccion,
        telefono: place.telefono,
        zona,
        estatus: 'Nuevo',
        prioridad: 'Media',
        pagina_web: place.pagina_web || null,
        google_place_id: place.google_place_id || null,
        rating: place.rating ?? null,
        user_ratings_total: place.user_ratings_total ?? null,
        notas_generales: place.rating
          ? `Google Places · Rating ${place.rating} (${place.user_ratings_total || 0} reseñas)`
          : 'Google Places',
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      alert(data.error || 'No se pudo añadir el lead.');
      if (btnEl) {
        btnEl.disabled = false;
        btnEl.textContent = '+ Añadir a Leads';
      }
      return;
    }

    placesResultsCache[idx]._added = true;
    placesResultsCache[idx].yaExiste = true;
    renderPlacesResults();
    loadAllData();
  } catch (err) {
    alert(err.message || 'Error al guardar el lead.');
    if (btnEl) {
      btnEl.disabled = false;
      btnEl.textContent = '+ Añadir a Leads';
    }
  }
}

let activeFichaLead = null;

function normalizeWebsiteUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  return `https://${s}`;
}

function syncFichaWebLink() {
  const raw = document.getElementById('fd-web').value;
  const linkEl = document.getElementById('fd-web-link');
  const url = normalizeWebsiteUrl(raw);
  if (url) {
    linkEl.href = url;
    linkEl.classList.remove('hidden');
  } else {
    linkEl.classList.add('hidden');
  }
}

function refreshFichaMap() {
  const clinica = document.getElementById('fd-clinica').value.trim();
  const dir = document.getElementById('fd-dir').value.trim();
  const zona = document.getElementById('fd-zona').value.trim();
  const q = dir || [clinica, zona, 'México'].filter(Boolean).join(', ');
  const encoded = encodeURIComponent(q || 'México');
  document.getElementById('fd-map-iframe').src = `https://maps.google.com/maps?q=${encoded}&t=&z=15&ie=UTF8&iwloc=&output=embed`;
  document.getElementById('fd-maps-link').href = `https://www.google.com/maps/search/?api=1&query=${encoded}`;
}

async function openLeadDetailModal(leadId) {
  const res = await apiFetch(`/api/crm/leads/${leadId}`);
  const detail = await res.json().catch(() => null);
  if (!res.ok || !detail) {
    return alert(detail?.error || 'No se pudo cargar la ficha del prospecto.');
  }
  activeFichaLead = detail;
  const ph = formatMxPhone(detail.telefono);

  document.getElementById('ficha-title').textContent = detail.clinica_nombre || 'Ficha del Prospecto';
  document.getElementById('ficha-status-badge').textContent = detail.estatus || 'Nuevo';
  document.getElementById('ficha-subtitle').textContent = `${ph.display || detail.telefono || ''} ${detail.zona ? '• ' + detail.zona : ''}`;
  document.getElementById('ficha-btn-call').href = ph.e164 ? `tel:+${ph.e164}` : '#';

  document.getElementById('fd-id').value = detail.id;
  document.getElementById('fd-clinica').value = detail.clinica_nombre || '';
  document.getElementById('fd-doctor').value = detail.doctor_nombre || '';
  document.getElementById('fd-tel').value = detail.telefono || '';
  document.getElementById('fd-email').value = detail.email || '';
  document.getElementById('fd-web').value = detail.pagina_web || '';
  document.getElementById('fd-zona').value = detail.zona || '';
  document.getElementById('fd-sistema').value = detail.sistema_actual || '';
  document.getElementById('fd-dir').value = detail.direccion || '';
  document.getElementById('fd-prioridad').value = detail.prioridad || 'Media';
  document.getElementById('fd-proxima').value = detail.proxima_accion
    ? String(detail.proxima_accion).replace(' ', 'T').slice(0, 16)
    : '';
  document.getElementById('fd-notas').value = detail.notas_generales || '';

  const curStatus = detail.estatus || 'Nuevo';
  document.getElementById('fd-estatus').innerHTML = STATUS_OPTIONS.map(
    (s) => `<option value="${esc(s)}" ${s === curStatus ? 'selected' : ''}>${esc(s)}</option>`
  ).join('');

  syncFichaWebLink();
  refreshFichaMap();
  renderFichaNotes(detail.interacciones || []);
  document.getElementById('fd-new-note').value = '';
  document.getElementById('lead-detail-modal').classList.remove('hidden');
  loadFichaReviews(detail.id, false);
}

async function loadFichaReviews(leadId, forceRefresh = false) {
  const listEl = document.getElementById('fd-reviews-list');
  const sumEl = document.getElementById('fd-reviews-summary');
  const btn = document.getElementById('fd-reviews-refresh-btn');
  listEl.innerHTML = '<p class="text-center text-slate-400 py-3">Consultando reseñas en Google...</p>';
  if (btn) btn.disabled = true;

  try {
    const res = await apiFetch(`/api/crm/leads/${leadId}/resenas${forceRefresh ? '?refresh=1' : ''}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      sumEl.textContent = '';
      listEl.innerHTML = `<p class="text-amber-700 bg-amber-50 border border-amber-200 rounded-xl p-2.5 font-semibold">${esc(data.error || 'No se pudieron cargar las reseñas.')}</p>`;
      return;
    }

    if (data.rating) {
      sumEl.textContent = `★ ${data.rating} (${data.user_ratings_total || 0})`;
      sumEl.classList.remove('hidden');
    } else {
      sumEl.textContent = 'Sin calificación';
    }

    if (data.pagina_web && !document.getElementById('fd-web').value.trim()) {
      document.getElementById('fd-web').value = data.pagina_web;
      syncFichaWebLink();
    }

    const reviews = Array.isArray(data.reviews) ? data.reviews : [];
    if (reviews.length === 0) {
      listEl.innerHTML = '<p class="text-center text-slate-400 py-3">No hay reseñas disponibles para este consultorio.</p>';
      return;
    }

    listEl.innerHTML = reviews
      .map(
        (rv) => `
        <div class="p-2.5 rounded-xl border border-slate-200 bg-amber-50/30 space-y-1">
          <div class="flex items-center justify-between text-[10px]">
            <span class="font-black text-slate-800">${esc(rv.author || 'Usuario')}</span>
            <span class="font-bold text-amber-700">${rv.rating ? `★ ${esc(rv.rating)}` : ''} ${rv.relativeTime ? `• ${esc(rv.relativeTime)}` : ''}</span>
          </div>
          <p class="text-slate-700 leading-relaxed">${esc(rv.text || 'Calificación sin comentario.')}</p>
        </div>`
      )
      .join('');
  } catch (err) {
    listEl.innerHTML = `<p class="text-rose-700 p-2">${esc(err.message || 'Error cargando reseñas.')}</p>`;
  } finally {
    if (btn) btn.disabled = false;
  }
}

function refreshFichaReviews() {
  const id = Number(document.getElementById('fd-id').value);
  if (id) loadFichaReviews(id, true);
}

function renderFichaNotes(items) {
  const listEl = document.getElementById('fd-notes-list');
  if (!items || items.length === 0) {
    listEl.innerHTML = '<p class="text-center text-slate-400 py-4">Aún no hay notas o interacciones registradas.</p>';
    return;
  }
  listEl.innerHTML = items
    .map(
      (it) => `
      <div class="p-2.5 rounded-xl border border-slate-200 bg-slate-50 space-y-1">
        <div class="flex items-center justify-between text-[10px]">
          <span class="font-black text-cyan-800 bg-cyan-50 border border-cyan-200 px-1.5 py-0.5 rounded">${esc(it.tipo)}</span>
          <span class="font-mono text-slate-400">${esc(formatShortDate(it.fecha))}</span>
        </div>
        <p class="text-slate-700 font-medium">${esc(it.resultado)}</p>
      </div>`
    )
    .join('');
}

async function saveLeadDetail(e) {
  e.preventDefault();
  const id = document.getElementById('fd-id').value;
  const payload = {
    clinica_nombre: document.getElementById('fd-clinica').value,
    doctor_nombre: document.getElementById('fd-doctor').value,
    telefono: document.getElementById('fd-tel').value,
    email: document.getElementById('fd-email').value,
    pagina_web: document.getElementById('fd-web').value,
    zona: document.getElementById('fd-zona').value,
    sistema_actual: document.getElementById('fd-sistema').value,
    direccion: document.getElementById('fd-dir').value,
    estatus: document.getElementById('fd-estatus').value,
    prioridad: document.getElementById('fd-prioridad').value,
    proxima_accion: document.getElementById('fd-proxima').value || null,
    notas_generales: document.getElementById('fd-notas').value,
  };
  const res = await apiFetch(`/api/crm/leads/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return alert(data.error || 'Error guardando ficha.');
  document.getElementById('ficha-title').textContent = data.clinica_nombre;
  document.getElementById('ficha-status-badge').textContent = data.estatus;
  refreshFichaMap();
  await loadAllData();
  alert('Ficha actualizada correctamente.');
}

async function addFichaNote(e) {
  e.preventDefault();
  const id = document.getElementById('fd-id').value;
  const input = document.getElementById('fd-new-note');
  const text = input.value.trim();
  if (!id || !text) return;
  const res = await apiFetch(`/api/crm/leads/${id}/interacciones`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tipo: 'Nota', resultado: text }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) return alert(data.error || 'No se pudo guardar la nota.');
  input.value = '';
  const detailRes = await apiFetch(`/api/crm/leads/${id}`);
  const detail = await detailRes.json().catch(() => null);
  if (detail) renderFichaNotes(detail.interacciones || []);
  await loadAllData();
}

function openQuickCallFromFicha() {
  if (!activeFichaLead) return;
  openQuickCallModal(activeFichaLead.id);
}

function openWhatsAppFromFicha() {
  if (!activeFichaLead) return;
  openWhatsAppModal(activeFichaLead.id);
}

let pendingDeleteLeadId = null;
let pendingDeleteCloseFicha = false;

function deleteLeadFromList(leadId) {
  const lead = leadsData.find((x) => x.id === leadId);
  const name = lead ? lead.clinica_nombre : `#${leadId}`;
  pendingDeleteLeadId = leadId;
  pendingDeleteCloseFicha = false;
  document.getElementById('delete-lead-msg').textContent =
    `¿Seguro que deseas eliminar el lead "${name}" y todo su historial de interacciones? Esta acción no se puede deshacer.`;
  document.getElementById('delete-lead-modal').classList.remove('hidden');
}

function deleteLeadFromFicha() {
  const id = Number(document.getElementById('fd-id').value);
  if (!id) return;
  const name = document.getElementById('fd-clinica').value || `#${id}`;
  pendingDeleteLeadId = id;
  pendingDeleteCloseFicha = true;
  document.getElementById('delete-lead-msg').textContent =
    `¿Seguro que deseas eliminar el lead "${name}" y todo su historial de interacciones? Esta acción no se puede deshacer.`;
  document.getElementById('delete-lead-modal').classList.remove('hidden');
}

async function confirmDeleteLead() {
  if (!pendingDeleteLeadId) return;
  const btn = document.getElementById('delete-lead-confirm-btn');
  btn.disabled = true;
  btn.textContent = 'Eliminando...';
  try {
    const res = await apiFetch(`/api/crm/leads/${pendingDeleteLeadId}`, { method: 'DELETE' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      alert(data.error || 'No se pudo eliminar el lead.');
      return;
    }
    closeModal('delete-lead-modal');
    if (pendingDeleteCloseFicha) closeModal('lead-detail-modal');
    pendingDeleteLeadId = null;
    await loadAllData();
  } catch (err) {
    alert(err.message || 'Error al eliminar el lead.');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Sí, Eliminar Lead';
  }
}

async function deleteChangelogEntry(id) {
  if (!confirm('¿Eliminar este registro de cambio?')) return;
  await apiFetch(`/api/crm/changelog/${id}`, { method: 'DELETE' });
  await loadAllData();
}

// Bootstrap Login & Session
document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = document.getElementById('login-error');
  errEl.classList.add('hidden');
  const username = document.getElementById('login-user').value.trim();
  const password = document.getElementById('login-pass').value;
  try {
    const res = await fetch('/api/crm/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.token) {
      errEl.textContent = data.error || 'Credenciales inválidas';
      errEl.classList.remove('hidden');
      return;
    }
    setToken(data.token);
    showApp();
    await loadAllData();
  } catch (err) {
    errEl.textContent = err.message || 'Error de conexión';
    errEl.classList.remove('hidden');
  }
});

(async () => {
  if (!getToken()) {
    showLogin();
    return;
  }
  try {
    showApp();
    await loadAllData();
  } catch {
    showLogin();
  }
})();
