import React, { useState, useEffect } from 'react';
import {
  AuditLogEntry, AuditIntegrityStatus, BackupEntry, SchemaMigrationEntry
} from '../../types';
import { api } from '../../services/api';
import { toast } from '../UI/FeedbackProvider';
import {
  X, ShieldCheck, AlertTriangle, Database, Download, RefreshCw,
  HardDrive, Search, CheckCircle2, FileText, Lock
} from 'lucide-react';

interface ComplianceAuditModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ComplianceAuditModal: React.FC<ComplianceAuditModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'audit' | 'backups'>('audit');

  // Audit State
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [integrity, setIntegrity] = useState<AuditIntegrityStatus | null>(null);
  const [filterAction, setFilterAction] = useState<string>('');
  const [filterUser, setFilterUser] = useState<string>('');
  const [filterPatientId, setFilterPatientId] = useState<string>('');
  const [loadingAudit, setLoadingAudit] = useState<boolean>(false);

  // Backups & Migrations State
  const [backups, setBackups] = useState<BackupEntry[]>([]);
  const [schedule, setSchedule] = useState<{ intervalHours: number; retentionCount: number }>({
    intervalHours: 24,
    retentionCount: 14,
  });
  const [migrations, setMigrations] = useState<SchemaMigrationEntry[]>([]);
  const [loadingBackups, setLoadingBackups] = useState<boolean>(false);
  const [runningBackup, setRunningBackup] = useState<boolean>(false);

  useEffect(() => {
    if (isOpen) {
      loadAudit();
      loadBackups();
    }
  }, [isOpen]);

  const loadAudit = async () => {
    try {
      setLoadingAudit(true);
      const res = await api.getAuditLogs({
        accion: filterAction || undefined,
        username: filterUser || undefined,
        patient_id: filterPatientId || undefined,
        limit: 150,
      });
      setLogs(res.logs || []);
      setIntegrity(res.integrity || null);
    } catch (err) {
      console.error('Error cargando auditoría:', err);
    } finally {
      setLoadingAudit(false);
    }
  };

  const loadBackups = async () => {
    try {
      setLoadingBackups(true);
      const res = await api.getBackups();
      setBackups(res.backups || []);
      if (res.schedule) setSchedule(res.schedule);
      setMigrations(res.migrations || []);
    } catch (err) {
      console.error('Error cargando respaldos:', err);
    } finally {
      setLoadingBackups(false);
    }
  };

  const handleRunManualBackup = async () => {
    try {
      setRunningBackup(true);
      await api.runBackup();
      await Promise.all([loadBackups(), loadAudit()]);
      toast.success('Respaldo generado correctamente.');
    } catch (err: any) {
      toast.error(err.message || 'No se pudo generar el respaldo.');
    } finally {
      setRunningBackup(false);
    }
  };

  const formatBytes = (bytes: number) => {
    if (!bytes) return '0 B';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/65 backdrop-blur-sm animate-in fade-in">
      <div className="bg-white w-full max-w-5xl max-h-[92vh] rounded-3xl shadow-2xl flex flex-col overflow-hidden border border-slate-200">
        {/* Header */}
        <div className="px-6 py-4 bg-gradient-to-r from-[#0f4c5c] via-slate-800 to-[#0f4c5c] text-white flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <div className="p-2.5 bg-white/15 rounded-2xl">
              <ShieldCheck size={22} className="text-cyan-300" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black tracking-tight">
                Cumplimiento NOM-024 / NOM-004: Auditoría Inmutable & Respaldos
              </h2>
              <p className="text-xs text-slate-300">
                Cadena criptográfica SHA-256 de eventos clínicos, control de versiones SQLite y copias de seguridad verificadas
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 text-white/80 hover:text-white hover:bg-white/10 rounded-full"
          >
            <X size={20} />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-6 pt-3 text-xs font-bold">
          <div className="flex space-x-2">
            <button
              type="button"
              onClick={() => setActiveTab('audit')}
              className={`flex items-center space-x-2 px-4 py-2.5 rounded-t-xl border-b-2 transition-all ${
                activeTab === 'audit'
                  ? 'bg-white text-cyan-800 border-cyan-600 shadow-2xs'
                  : 'text-slate-500 border-transparent hover:text-slate-800'
              }`}
            >
              <Lock size={14} />
              <span>Bitácora de Auditoría ({logs.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('backups')}
              className={`flex items-center space-x-2 px-4 py-2.5 rounded-t-xl border-b-2 transition-all ${
                activeTab === 'backups'
                  ? 'bg-white text-cyan-800 border-cyan-600 shadow-2xs'
                  : 'text-slate-500 border-transparent hover:text-slate-800'
              }`}
            >
              <HardDrive size={14} />
              <span>Respaldos SQLite ({backups.length})</span>
            </button>
          </div>

          {integrity && (
            <div className={`mb-2 px-3 py-1 rounded-full text-[11px] font-black flex items-center space-x-1.5 ${
              integrity.valid
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-rose-100 text-rose-800'
            }`}>
              {integrity.valid ? <CheckCircle2 size={13} /> : <AlertTriangle size={13} />}
              <span>
                {integrity.valid
                  ? `Cadena Íntegra (${integrity.totalEntries} registros SHA-256)`
                  : `Alerta en Cadena (#${integrity.brokenAtId})`}
              </span>
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5 text-xs">
          {activeTab === 'audit' && (
            <div className="space-y-4">
              {/* Filters */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-2xl border border-slate-200">
                <input
                  type="text"
                  placeholder="Filtrar usuario (ej. raguilar)"
                  value={filterUser}
                  onChange={(e) => setFilterUser(e.target.value)}
                  className="p-2 bg-white border border-slate-300 rounded-xl"
                />
                <input
                  type="text"
                  placeholder="Acción (ej. NOTA_CREATE, LOGIN_OK)"
                  value={filterAction}
                  onChange={(e) => setFilterAction(e.target.value)}
                  className="p-2 bg-white border border-slate-300 rounded-xl"
                />
                <input
                  type="number"
                  placeholder="ID Paciente"
                  value={filterPatientId}
                  onChange={(e) => setFilterPatientId(e.target.value)}
                  className="p-2 bg-white border border-slate-300 rounded-xl"
                />
                <button
                  type="button"
                  onClick={loadAudit}
                  disabled={loadingAudit}
                  className="px-4 py-2 bg-cyan-600 hover:bg-cyan-700 text-white font-black rounded-xl flex items-center justify-center space-x-1.5"
                >
                  <Search size={14} />
                  <span>{loadingAudit ? 'Verificando...' : 'Filtrar & Verificar Cadena'}</span>
                </button>
              </div>

              {/* Logs Table */}
              <div className="border border-slate-200 rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead className="bg-slate-100 text-[10px] font-black uppercase text-slate-500">
                      <tr>
                        <th className="p-3">#</th>
                        <th className="p-3">Fecha / Hora</th>
                        <th className="p-3">Usuario / Rol</th>
                        <th className="p-3">Acción</th>
                        <th className="p-3">Recurso</th>
                        <th className="p-3">IP</th>
                        <th className="p-3">Hash SHA-256</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {logs.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="p-8 text-center text-slate-400">
                            No hay eventos registrados con los filtros actuales.
                          </td>
                        </tr>
                      ) : (
                        logs.map((log) => (
                          <tr key={log.id} className="hover:bg-slate-50">
                            <td className="p-3 font-mono text-slate-400">{log.id}</td>
                            <td className="p-3 font-mono text-[11px] text-slate-700 whitespace-nowrap">
                              {new Date(log.created_at).toLocaleString('es-MX')}
                            </td>
                            <td className="p-3">
                              <span className="font-bold text-slate-800">{log.username || 'SYSTEM'}</span>
                              <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 uppercase font-bold">
                                {log.rol}
                              </span>
                            </td>
                            <td className="p-3">
                              <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${
                                log.accion.includes('FAIL') || log.accion.includes('VOID') || log.accion.includes('DELETE') || log.accion.includes('BLOCKED')
                                  ? 'bg-rose-100 text-rose-800'
                                  : log.accion.includes('SEAL') || log.accion.includes('BACKUP') || log.accion.includes('LOGIN_OK')
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : 'bg-cyan-100 text-cyan-800'
                              }`}>
                                {log.accion}
                              </span>
                            </td>
                            <td className="p-3 text-slate-600">
                              <div>
                                <span className="font-semibold">{log.recurso}</span>
                                {log.recurso_id && <span className="font-mono text-[11px] text-slate-400 ml-1">#{log.recurso_id}</span>}
                                {log.patient_id && <span className="ml-1 text-[10px] text-cyan-700 font-bold">(Pac #{log.patient_id})</span>}
                              </div>
                              {log.detalles && (
                                <p className="text-[10px] text-slate-400 truncate max-w-xs" title={log.detalles}>
                                  {log.detalles}
                                </p>
                              )}
                            </td>
                            <td className="p-3 font-mono text-[11px] text-slate-500">{log.ip_address || '-'}</td>
                            <td className="p-3 font-mono text-[10px] text-slate-400" title={log.entry_hash || ''}>
                              {log.entry_hash ? `${log.entry_hash.slice(0, 12)}…` : '-'}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'backups' && (
            <div className="space-y-5">
              {/* Scheduler Banner */}
              <div className="bg-cyan-50 border border-cyan-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5 text-cyan-950">
                  <h4 className="font-black text-sm flex items-center space-x-2">
                    <Database size={16} className="text-cyan-700" />
                    <span>Respaldos Atómicos SQLite (VACUUM INTO · Modo WAL)</span>
                  </h4>
                  <p className="text-xs text-cyan-800">
                    Programación automática cada <strong>{schedule.intervalHours} horas</strong> • Retención histórica de <strong>{schedule.retentionCount} copias</strong> verificadas con SHA-256.
                  </p>
                </div>

                <button
                  type="button"
                  onClick={handleRunManualBackup}
                  disabled={runningBackup}
                  className="px-4 py-2.5 bg-cyan-600 hover:bg-cyan-700 text-white font-black rounded-xl shadow-sm flex items-center space-x-1.5"
                >
                  <RefreshCw size={14} className={runningBackup ? 'animate-spin' : ''} />
                  <span>{runningBackup ? 'Generando Copia...' : 'Generar Respaldo Ahora'}</span>
                </button>
              </div>

              {/* Backups List */}
              <div className="border border-slate-200 rounded-2xl overflow-hidden">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-slate-100 text-[10px] font-black uppercase text-slate-500">
                    <tr>
                      <th className="p-3">Archivo Snapshot</th>
                      <th className="p-3">Origen</th>
                      <th className="p-3">Fecha Generación</th>
                      <th className="p-3">Tamaño</th>
                      <th className="p-3">Checksum SHA-256</th>
                      <th className="p-3 text-right">Acción</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {loadingBackups ? (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-slate-400">Cargando respaldos...</td>
                      </tr>
                    ) : backups.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-slate-400">
                          Aún no hay respaldos registrados. Haz clic en "Generar Respaldo Ahora".
                        </td>
                      </tr>
                    ) : (
                      backups.map((b) => (
                        <tr key={b.filename} className="hover:bg-slate-50">
                          <td className="p-3 font-mono font-bold text-slate-800">{b.filename}</td>
                          <td className="p-3">
                            <span className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                              b.reason === 'manual' ? 'bg-purple-100 text-purple-800' : 'bg-emerald-100 text-emerald-800'
                            }`}>
                              {b.reason}
                            </span>
                          </td>
                          <td className="p-3 text-slate-600">{new Date(b.created_at).toLocaleString('es-MX')}</td>
                          <td className="p-3 font-mono text-slate-700">{formatBytes(b.size_bytes)}</td>
                          <td className="p-3 font-mono text-[10px] text-slate-400" title={b.sha256 || ''}>
                            {b.sha256 ? `${b.sha256.slice(0, 16)}…` : '-'}
                          </td>
                          <td className="p-3 text-right">
                            <button
                              type="button"
                              onClick={() => api.downloadBackup(b.filename)}
                              className="px-3 py-1.5 bg-slate-800 hover:bg-slate-900 text-white text-[11px] font-bold rounded-xl inline-flex items-center space-x-1"
                            >
                              <Download size={12} />
                              <span>Descargar .sqlite</span>
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>

              {/* Schema Migrations Info */}
              {migrations.length > 0 && (
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-4 space-y-2">
                  <h4 className="font-black text-slate-700 uppercase text-[10px] tracking-wider flex items-center space-x-1.5">
                    <FileText size={13} className="text-cyan-600" />
                    <span>Historial Formal de Migraciones SQLite (schema_migrations)</span>
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {migrations.map((m) => (
                      <span
                        key={m.version}
                        className="px-2.5 py-1 bg-white border border-slate-200 rounded-lg font-mono text-[11px] text-slate-700"
                      >
                        v{m.version}: {m.name}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
