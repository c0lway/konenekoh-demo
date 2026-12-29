import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Baby, Building2, ChevronRight, Phone, Search, Stethoscope, User, X } from 'lucide-react';
import { Doctor, Patient } from '../../types';
import { getPatientAvatarUrl } from '../../utils/patientAvatar';

interface PatientQuickSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  patients: Patient[];
  doctors: Doctor[];
  onSelectPatient: (patient: Patient) => void;
}

function calculateAge(dateStr?: string): number {
  if (!dateStr) return 0;
  const birth = new Date(dateStr);
  if (Number.isNaN(birth.getTime())) return 0;
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
  return age > 0 ? age : 0;
}

export const PatientQuickSearchModal: React.FC<PatientQuickSearchModalProps> = ({
  isOpen,
  onClose,
  patients,
  doctors,
  onSelectPatient,
}) => {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const doctorNameById = useMemo(() => {
    const map = new Map<number, string>();
    doctors.forEach((d) => map.set(d.id, d.nombre));
    return map;
  }, [doctors]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return patients.slice(0, 12);
    return patients
      .filter((p) => {
        const docName = (doctorNameById.get(p.doctor_id || 0) || p.doctor_nombre || '').toLowerCase();
        return (
          p.nombre.toLowerCase().includes(q) ||
          (p.expediente || '').toLowerCase().includes(q) ||
          (p.telefono || '').toLowerCase().includes(q) ||
          (p.celular || '').toLowerCase().includes(q) ||
          docName.includes(q)
        );
      })
      .slice(0, 18);
  }, [patients, query, doctorNameById]);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setActiveIndex(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  if (!isOpen) return null;

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0));
      return;
    }
    if (e.key === 'Enter' && filtered[activeIndex]) {
      e.preventDefault();
      onSelectPatient(filtered[activeIndex]);
      onClose();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Buscador rápido de pacientes"
      className="fixed inset-0 z-[90] flex items-start justify-center pt-[10vh] p-4 bg-slate-900/55 backdrop-blur-xs animate-in fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={handleKeyDown}
    >
      <div className="bg-white w-full max-w-2xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center gap-3 px-5 py-3.5 border-b border-slate-100 bg-slate-50/70">
          <Search size={18} className="text-[var(--brand-primary-dark)] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar paciente por nombre, expediente, teléfono o médico..."
            aria-label="Buscar paciente"
            className="w-full bg-transparent text-sm font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:shadow-none"
          />
          <kbd className="hidden sm:inline-flex items-center px-2 py-0.5 text-[11px] font-bold text-slate-500 bg-white border border-slate-200 rounded-lg">
            Esc
          </kbd>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar buscador rápido"
            className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        <div className="max-h-[60vh] overflow-y-auto divide-y divide-slate-100 p-2">
          {filtered.length === 0 ? (
            <div className="py-12 text-center space-y-2 text-slate-400">
              <User size={28} className="mx-auto text-slate-300" />
              <p className="text-xs font-semibold">No hay pacientes que coincidan con "{query}".</p>
            </div>
          ) : (
            filtered.map((p, index) => {
              const age = calculateAge(p.fecha_nacimiento);
              const isMinor = age > 0 && age < 18;
              const docName = doctorNameById.get(p.doctor_id || 0) || p.doctor_nombre;
              const isActive = index === activeIndex;
              return (
                <button
                  key={p.id}
                  type="button"
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => {
                    onSelectPatient(p);
                    onClose();
                  }}
                  className={`w-full px-3.5 py-2.5 rounded-2xl flex items-center justify-between gap-3 text-left transition-colors ${
                    isActive
                      ? 'bg-[var(--brand-primary-soft)] ring-1 ring-[var(--brand-primary-ring)]'
                      : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={getPatientAvatarUrl(p)}
                      alt={p.nombre}
                      className="w-10 h-10 rounded-full object-cover ring-2 ring-white shadow-xs shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-bold text-slate-900 truncate">{p.nombre}</span>
                        <span className="text-[11px] font-mono font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                          #{p.expediente}
                        </span>
                        {isMinor && (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-900 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                            <Baby size={12} />
                            <span>{age}a</span>
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3 text-[11px] text-slate-500 mt-0.5 flex-wrap">
                        {p.telefono && (
                          <span className="inline-flex items-center gap-1 font-medium">
                            <Phone size={11} className="text-slate-400" />
                            {p.telefono}
                          </span>
                        )}
                        {p.location_codigo && (
                          <span className="inline-flex items-center gap-1 font-semibold text-purple-700">
                            <Building2 size={11} />
                            {p.location_nombre || p.location_codigo}
                          </span>
                        )}
                        {docName && (
                          <span className="inline-flex items-center gap-1 font-semibold text-cyan-800">
                            <Stethoscope size={11} />
                            {docName}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                  <ChevronRight size={16} className={isActive ? 'text-[var(--brand-primary-dark)]' : 'text-slate-300'} />
                </button>
              );
            })
          )}
        </div>

        <div className="px-5 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-[11px] text-slate-500 font-medium">
          <span>Usa las flechas para navegar y Enter para abrir el expediente</span>
          <span>{patients.length} pacientes en sede actual</span>
        </div>
      </div>
    </div>
  );
};
