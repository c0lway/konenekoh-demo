import React, { useState, useEffect } from 'react';
import { Patient, PagosSummary, Pago, ClinicaConfig } from '../../types';
import { api } from '../../services/api';
import { toast, confirmAction, promptAction } from '../UI/FeedbackProvider';
import { KonenekohIsotipo, hasCustomClinicLogo } from '../UI/KonenekohIsotipo';
import { 
  Plus, CreditCard, Banknote, DollarSign, Calendar, Trash2, 
  ArrowDownCircle, CheckCircle2, AlertCircle, FileText, Wallet, Printer, X, Building2, User, Mail
} from 'lucide-react';

interface PagosModuleProps {
  patient: Patient;
}

export const PagosModule: React.FC<PagosModuleProps> = ({ patient }) => {
  const [summary, setSummary] = useState<PagosSummary>({ total: 0, total_pagado: 0, saldo: 0, pagos: [] });
  const [loading, setLoading] = useState<boolean>(true);
  const [showAddModal, setShowAddModal] = useState<boolean>(false);
  const [showEstadoCuentaModal, setShowEstadoCuentaModal] = useState<boolean>(false);
  const [clinicaConfig, setClinicaConfig] = useState<ClinicaConfig | null>(null);
  const [sendingStatement, setSendingStatement] = useState<boolean>(false);

  const handleSendStatementEmail = async () => {
    const emailTo = patient.email || await promptAction({
      title: 'Enviar Estado de Cuenta',
      message: 'Ingresa el correo electrónico del paciente o tutor:',
      placeholder: 'correo@ejemplo.com',
      inputType: 'email',
      confirmLabel: 'Enviar correo',
    });
    if (!emailTo || !emailTo.trim()) return;
    try {
      setSendingStatement(true);
      const res = await api.sendPatientDocument(patient.id, 'estado_cuenta', undefined, emailTo.trim());
      toast.success(res.message);
    } catch (err: any) {
      toast.error(err.message || 'No se pudo enviar el estado de cuenta.');
    } finally {
      setSendingStatement(false);
    }
  };

  // Form
  const [monto, setMonto] = useState<number | ''>('');
  const [tipoPago, setTipoPago] = useState<string>('Efectivo');
  const [fecha, setFecha] = useState<string>(new Date().toISOString().split('T')[0]);
  const [notas, setNotas] = useState<string>('');

  useEffect(() => {
    loadPagos();
    loadConfig();
  }, [patient.id]);

  const loadConfig = async () => {
    try {
      const cfg = await api.getClinicaConfig();
      setClinicaConfig(cfg);
    } catch (e) {
      console.error('Error cargando config en PagosModule:', e);
    }
  };

  const loadPagos = async () => {
    try {
      setLoading(true);
      const data = await api.getPagosSummary(patient.id);
      setSummary(data);
    } catch (err) {
      console.error('Error al cargar pagos:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleAddPago = async () => {
    if (!monto || Number(monto) <= 0) {
      toast.warning('Ingresa un monto válido');
      return;
    }
    try {
      await api.addPago(patient.id, {
        fecha,
        monto: Number(monto),
        tipo_pago: tipoPago,
        notas,
      });
      setShowAddModal(false);
      setMonto('');
      setNotas('');
      loadPagos();
    } catch (err) {
      console.error('Error al registrar pago:', err);
    }
  };

  const handleDeletePago = async (id: number) => {
    const ok = await confirmAction({
      title: 'Eliminar pago',
      message: '¿Deseas eliminar este registro de pago?',
      confirmLabel: 'Eliminar',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await api.deletePago(id);
      loadPagos();
    } catch (err) {
      console.error('Error al eliminar pago:', err);
    }
  };

  const isLiquidated = summary.saldo <= 0;

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* 1. FINANCIAL SUMMARY KPI CARDS (Clean, Modern Aesthetics) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-4 gap-4">
        {/* Total Presupuestado */}
        <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-xs flex flex-col justify-between space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-slate-400">
              Total Presupuestado
            </span>
            <div className="w-8 h-8 rounded-xl bg-cyan-50 text-cyan-700 flex items-center justify-center font-bold">
              <Wallet size={16} />
            </div>
          </div>
          <div>
            <div className="text-2xl font-black text-slate-900 font-mono tracking-tight">
              ${summary.total.toLocaleString('es-MX', { minimumFractionDigits: 2 })}
            </div>
            <div className="text-[11px] text-slate-500 font-semibold mt-0.5">
              Suma de tratamientos aprobados
            </div>
          </div>
        </div>

        {/* Total Pagado (Abonos) */}
        <div className="bg-white rounded-3xl p-5 border border-slate-200 shadow-xs flex flex-col justify-between space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-emerald-600">
              Total Pagado
            </span>
            <div className="w-8 h-8 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center font-bold">
              <CheckCircle2 size={16} />
            </div>
          </div>
          <div>
            <div className="text-2xl font-black text-emerald-700 font-mono tracking-tight">
              ${summary.total_pagado.toLocaleString('es-MX', { minimumFractionDigits: 2 })}
            </div>
            <div className="text-[11px] text-emerald-800/80 font-semibold mt-0.5">
              {summary.pagos.length} abonos recibidos
            </div>
          </div>
        </div>

        {/* Saldo Pendiente */}
        <div className={`rounded-3xl p-5 border shadow-xs flex flex-col justify-between space-y-2 ${
          isLiquidated
            ? 'bg-emerald-50/60 border-emerald-200'
            : 'bg-amber-50/70 border-amber-300'
        }`}>
          <div className="flex items-center justify-between">
            <span className={`text-[11px] font-black uppercase tracking-wider ${
              isLiquidated ? 'text-emerald-800' : 'text-amber-900'
            }`}>
              Saldo Pendiente
            </span>
            <div className={`w-8 h-8 rounded-xl flex items-center justify-center font-bold ${
              isLiquidated ? 'bg-emerald-200 text-emerald-800' : 'bg-amber-200 text-amber-900'
            }`}>
              {isLiquidated ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
            </div>
          </div>
          <div>
            <div className={`text-2xl font-black font-mono tracking-tight ${
              isLiquidated ? 'text-emerald-900' : 'text-amber-950'
            }`}>
              ${summary.saldo.toLocaleString('es-MX', { minimumFractionDigits: 2 })}
            </div>
            <div className="text-[11px] font-bold mt-0.5">
              {isLiquidated ? (
                <span className="text-emerald-700">✓ Cuenta al corriente (Sin adeudo)</span>
              ) : (
                <span className="text-amber-800">Pendiente de liquidación</span>
              )}
            </div>
          </div>
        </div>

        {/* Action Buttons: Añadir Pago & Entregar Estado de Cuenta */}
        <div className="sm:col-span-3 lg:col-span-1 flex flex-col justify-between gap-2.5">
          <button
            type="button"
            onClick={() => setShowAddModal(true)}
            className="w-full flex-1 min-h-[46px] bg-[#10b981] hover:bg-[#059669] text-white font-black text-xs rounded-2xl shadow-xs hover:shadow-md transition-all active:scale-95 flex items-center justify-center space-x-2 p-3"
          >
            <Banknote size={18} />
            <span>+ Registrar Abono</span>
          </button>

          <button
            type="button"
            onClick={() => setShowEstadoCuentaModal(true)}
            className="w-full flex-1 min-h-[46px] bg-white hover:bg-slate-50 text-slate-700 hover:text-cyan-800 font-black text-xs rounded-2xl border border-slate-200 shadow-xs transition-all active:scale-95 flex items-center justify-center space-x-2 p-3"
          >
            <Printer size={16} className="text-[#00b4d8]" />
            <span>Entregar Estado de Cuenta</span>
          </button>
        </div>
      </div>

      {/* 2. LEDGER TABLE (Modern Financial Table) */}
      <div className="bg-white rounded-3xl shadow-xs border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-black text-sm uppercase tracking-wide text-slate-800">
              Historial de Pagos & Recibos de Abono
            </h3>
            <p className="text-xs text-slate-400">
              Registro contable de anticipos, liquidaciones y formas de pago
            </p>
          </div>
          <div className="flex items-center space-x-2">
            <button
              type="button"
              onClick={() => setShowEstadoCuentaModal(true)}
              className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs rounded-xl transition-all flex items-center space-x-1.5"
            >
              <Printer size={13} className="text-slate-600" />
              <span>Imprimir Estado de Cuenta</span>
            </button>
            <span className="text-xs font-bold text-slate-500 bg-slate-100 px-3 py-1 rounded-full">
              {summary.pagos.length} movimientos
            </span>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 font-black text-[10px] uppercase tracking-wider">
              <tr>
                <th className="py-3 px-5 w-12">#</th>
                <th className="py-3 px-5">Folio Recibo</th>
                <th className="py-3 px-5">Fecha</th>
                <th className="py-3 px-5 text-right">Monto</th>
                <th className="py-3 px-5">Método de Pago</th>
                <th className="py-3 px-5">Concepto / Notas</th>
                <th className="py-3 px-5 text-right">Acción</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 font-medium">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400">
                    Cargando historial financiero...
                  </td>
                </tr>
              ) : summary.pagos.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-12 text-center text-slate-400 space-y-2">
                    <Banknote size={28} className="mx-auto text-slate-300" />
                    <p className="text-xs font-semibold">No hay abonos registrados para este paciente aún.</p>
                  </td>
                </tr>
              ) : (
                summary.pagos.map((p, idx) => (
                  <tr key={p.id} className="hover:bg-cyan-50/20 transition-colors">
                    <td className="py-3.5 px-5 text-slate-400 font-bold font-mono">{idx + 1}</td>
                    <td className="py-3.5 px-5 font-mono font-black text-cyan-800">
                      {p.folio_pago}
                    </td>
                    <td className="py-3.5 px-5 font-mono text-slate-600">{p.fecha}</td>
                    <td className="py-3.5 px-5 text-right font-mono font-black text-slate-900 text-sm">
                      ${p.monto.toLocaleString('es-MX', { minimumFractionDigits: 2 })}
                    </td>
                    <td className="py-3.5 px-5">
                      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-800">
                        {p.tipo_pago}
                      </span>
                    </td>
                    <td className="py-3.5 px-5 text-slate-600 max-w-xs truncate">
                      {p.notas || 'Abono a tratamiento'}
                    </td>
                    <td className="py-3.5 px-5 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeletePago(p.id)}
                        className="text-slate-400 hover:text-rose-600 p-1.5 rounded-lg hover:bg-rose-50 transition-colors"
                        title="Eliminar registro de pago"
                      >
                        <Trash2 size={15} />
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. ADD PAYMENT MODAL */}
      {showAddModal && (
        <div className="fixed inset-0 bg-slate-900/50 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-md w-full p-6 space-y-4 animate-in zoom-in-95 duration-150">
            <div className="flex items-center space-x-2.5 pb-3 border-b border-slate-100">
              <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold">
                <Banknote size={18} />
              </div>
              <h3 className="font-black text-base text-slate-900">Registrar Pago / Abono</h3>
            </div>

            <div className="space-y-3.5">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                  Monto a Recibir ($ MXN) *
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 font-black text-slate-400 text-sm">$</span>
                  <input
                    type="number"
                    step="50"
                    placeholder="0.00"
                    value={monto}
                    onChange={(e) => setMonto(parseFloat(e.target.value) || '')}
                    className="w-full pl-8 pr-3 py-2.5 text-base font-black font-mono border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-[#00b4d8] bg-slate-50 focus:bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                    Método de Pago
                  </label>
                  <select
                    value={tipoPago}
                    onChange={(e) => setTipoPago(e.target.value)}
                    className="w-full text-xs font-bold border border-slate-300 rounded-xl p-2.5 bg-white"
                  >
                    <option value="Efectivo">Efectivo</option>
                    <option value="Tarjeta de Débito">Tarjeta de Débito</option>
                    <option value="Tarjeta de Crédito">Tarjeta de Crédito</option>
                    <option value="Transferencia SPEI">Transferencia SPEI</option>
                    <option value="Cheque">Cheque</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                    Fecha del Pago
                  </label>
                  <input
                    type="date"
                    value={fecha}
                    onChange={(e) => setFecha(e.target.value)}
                    className="w-full text-xs font-bold border border-slate-300 rounded-xl p-2.5"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wide mb-1">
                  Notas o Concepto de Abono
                </label>
                <input
                  type="text"
                  placeholder="Ej. Anticipo resinas cuadrante superior"
                  value={notas}
                  onChange={(e) => setNotas(e.target.value)}
                  className="w-full text-xs border border-slate-300 rounded-xl p-2.5"
                />
              </div>
            </div>

            <div className="flex justify-end space-x-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-xl"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleAddPago}
                className="px-5 py-2.5 text-xs font-black bg-[#10b981] hover:bg-emerald-600 text-white rounded-xl shadow-xs transition-all active:scale-95"
              >
                Registrar Abono
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 4. MODAL IMPRIMIBLE: ESTADO DE CUENTA DEL PACIENTE */}
      {showEstadoCuentaModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs animate-in zoom-in-95 duration-150">
          <div className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]">
            {/* Header with Print CTA */}
            <div className="px-6 py-4 bg-slate-900 text-white flex items-center justify-between print:hidden">
              <div className="flex items-center space-x-2.5">
                <Printer size={18} className="text-cyan-400" />
                <h3 className="font-black text-sm">Estado de Cuenta Oficial del Paciente</h3>
              </div>
              <div className="flex items-center space-x-2">
                <button
                  type="button"
                  onClick={handleSendStatementEmail}
                  disabled={sendingStatement}
                  className="px-3.5 py-1.5 bg-slate-700 hover:bg-slate-600 text-white text-xs font-bold rounded-xl shadow-xs transition-all flex items-center space-x-1.5"
                >
                  <Mail size={14} />
                  <span>{sendingStatement ? 'Enviando...' : 'Enviar Correo'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="px-4 py-1.5 bg-[#00b4d8] hover:bg-[#0096c7] text-white text-xs font-black rounded-xl shadow-xs transition-all flex items-center space-x-1.5 active:scale-95"
                >
                  <Printer size={14} />
                  <span>Imprimir / Guardar PDF</span>
                </button>
                <button
                  type="button"
                  onClick={() => setShowEstadoCuentaModal(false)}
                  className="text-slate-400 hover:text-white p-1 rounded-lg"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Document Body (Printable Area) */}
            <div className="p-8 overflow-y-auto space-y-6 text-slate-800 bg-white">
              {/* Letterhead */}
              <div className="flex items-start justify-between border-b-2 border-cyan-500 pb-4">
                <div className="flex items-center space-x-3.5">
                  {hasCustomClinicLogo(clinicaConfig?.logotipo_url) ? (
                    <img
                      src={clinicaConfig!.logotipo_url}
                      alt="Logo"
                      className="h-14 w-14 object-contain rounded-lg"
                    />
                  ) : (
                    <KonenekohIsotipo
                      variant="badge"
                      primaryColor={clinicaConfig?.color_primario}
                      className="h-14 w-14"
                      title={clinicaConfig?.nombre_comercial || 'KoneneKoh Smile Maker'}
                    />
                  )}
                  <div>
                    <h1 className="text-base font-black tracking-tight text-cyan-900">
                      {clinicaConfig?.nombre_comercial || 'KoneneKoh Smile Maker'}
                    </h1>
                    <p className="text-xs font-semibold text-slate-500">
                      {clinicaConfig?.eslogan || 'Odontopediatría & Ortodoncia Especializada'}
                    </p>
                    <p className="text-[10px] text-slate-400 mt-0.5">
                      {clinicaConfig?.responsable_sanitario} • {clinicaConfig?.cedula_profesional}
                    </p>
                  </div>
                </div>

                <div className="text-right text-[10px] text-slate-500 space-y-0.5">
                  <span className="inline-block px-2 py-0.5 rounded-md bg-slate-100 font-mono font-bold text-slate-700">
                    EDC-{patient.expediente}-{new Date().getFullYear()}
                  </span>
                  <p className="font-semibold text-slate-700">{clinicaConfig?.telefono || '55 6969 3576'}</p>
                  <p>{clinicaConfig?.email || 'coldway@hotmail.com'}</p>
                  <p className="text-[9px] text-slate-400">Fecha de emisión: {new Date().toLocaleDateString('es-MX', { year: 'numeric', month: 'long', day: 'numeric' })}</p>
                </div>
              </div>

              {/* Title */}
              <div className="text-center py-1">
                <h2 className="text-sm font-black uppercase tracking-widest text-slate-900">
                  Estado de Cuenta & Registro de Pagos
                </h2>
              </div>

              {/* Patient Info Box */}
              <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Paciente:</span>
                  <span className="font-black text-slate-900 text-sm">{patient.nombre}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Expediente:</span>
                  <span className="font-mono font-bold text-cyan-800">{patient.expediente}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Tutor / Responsable:</span>
                  <span className="font-medium text-slate-700">{patient.padre_tutor || 'No registrado'}</span>
                </div>
                <div>
                  <span className="text-[10px] uppercase font-bold text-slate-400 block">Contacto:</span>
                  <span className="font-medium text-slate-700">{patient.celular || patient.telefono || 'N/A'}</span>
                </div>
              </div>

              {/* Summary KPIs */}
              <div className="grid grid-cols-3 gap-3 text-center">
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                  <span className="text-[10px] uppercase font-bold text-slate-500 block">Presupuestado</span>
                  <span className="text-lg font-black font-mono text-slate-900">
                    ${summary.total.toLocaleString('es-MX', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200">
                  <span className="text-[10px] uppercase font-bold text-emerald-700 block">Abonado / Pagado</span>
                  <span className="text-lg font-black font-mono text-emerald-700">
                    ${summary.total_pagado.toLocaleString('es-MX', { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className={`p-3 rounded-xl border ${summary.saldo <= 0 ? 'bg-emerald-50 border-emerald-200' : 'bg-amber-50 border-amber-300'}`}>
                  <span className="text-[10px] uppercase font-bold block text-slate-700">Saldo Pendiente</span>
                  <span className={`text-lg font-black font-mono ${summary.saldo <= 0 ? 'text-emerald-800' : 'text-amber-900'}`}>
                    ${summary.saldo.toLocaleString('es-MX', { minimumFractionDigits: 2 })}
                  </span>
                </div>
              </div>

              {/* Payments Table */}
              <div>
                <h4 className="text-xs font-black uppercase text-slate-700 tracking-wider mb-2">
                  Desglose de Abonos Registrados ({summary.pagos.length})
                </h4>
                <table className="w-full text-left text-xs border border-slate-200 rounded-xl overflow-hidden">
                  <thead className="bg-slate-100 text-slate-600 font-black text-[10px] uppercase">
                    <tr>
                      <th className="py-2 px-3">Fecha</th>
                      <th className="py-2 px-3">Folio</th>
                      <th className="py-2 px-3">Método</th>
                      <th className="py-2 px-3">Concepto / Notas</th>
                      <th className="py-2 px-3 text-right">Monto</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {summary.pagos.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-4 text-center text-slate-400 italic">
                          Sin abonos registrados aún en la cuenta
                        </td>
                      </tr>
                    ) : (
                      summary.pagos.map((p) => (
                        <tr key={p.id} className="text-slate-700">
                          <td className="py-2 px-3 font-semibold">{p.fecha}</td>
                          <td className="py-2 px-3 font-mono text-[11px] text-cyan-800">{(p as any).folio || `#PAG-${p.id}`}</td>
                          <td className="py-2 px-3">{p.tipo_pago}</td>
                          <td className="py-2 px-3 text-slate-500 italic max-w-xs truncate">{p.notas || 'Abono a tratamiento'}</td>
                          <td className="py-2 px-3 font-mono font-bold text-right text-emerald-700">
                            +${p.monto.toLocaleString('es-MX', { minimumFractionDigits: 2 })}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Terms & Signatures */}
              <div className="pt-6 border-t border-slate-200 space-y-6">
                <p className="text-[10px] text-slate-400 text-center italic">
                  {clinicaConfig?.nota_pie_presupuesto || 'Conserve este comprobante para cualquier aclaración o seguimiento del plan de tratamiento.'}
                </p>

                <div className="grid grid-cols-2 gap-12 pt-6 text-center text-xs">
                  <div className="border-t border-slate-400 pt-2">
                    <p className="font-bold text-slate-800">Recepción / Caja Administrativa</p>
                    <p className="text-[10px] text-slate-400">Firma y Sello de la Clínica</p>
                  </div>
                  <div className="border-t border-slate-400 pt-2">
                    <p className="font-bold text-slate-800">{patient.nombre}</p>
                    <p className="text-[10px] text-slate-400">Firma de Conformidad del Paciente o Tutor</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
