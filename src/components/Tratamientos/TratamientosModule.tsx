import React, { useState } from 'react';
import { Tratamiento } from '../../types';
import { api } from '../../services/api';
import { toast, confirmAction } from '../UI/FeedbackProvider';
import { Plus, X, Stethoscope, Edit2, Trash2 } from 'lucide-react';

interface TratamientosModuleProps {
  tratamientos: Tratamiento[];
  onRefresh: () => void;
  onClose?: () => void;
}

export const TratamientosModule: React.FC<TratamientosModuleProps> = ({
  tratamientos,
  onRefresh,
  onClose,
}) => {
  const [showModal, setShowModal] = useState<boolean>(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [codigo, setCodigo] = useState<string>('');
  const [nombre, setNombre] = useState<string>('');
  const [categoria, setCategoria] = useState<string>('Operatoria');
  const [precio, setPrecio] = useState<number>(850);
  const [color, setColor] = useState<string>('#ef4444');
  const [saving, setSaving] = useState<boolean>(false);

  const openNewModal = () => {
    setEditingId(null);
    setCodigo(`TRAT-${String(tratamientos.length + 1).padStart(2, '0')}`);
    setNombre('');
    setCategoria('Operatoria');
    setPrecio(850);
    setColor('#ef4444');
    setShowModal(true);
  };

  const openEditModal = (t: Tratamiento) => {
    setEditingId(t.id);
    setCodigo(t.codigo || '');
    setNombre(t.nombre);
    setCategoria(t.categoria || 'Operatoria');
    setPrecio(Number(t.precio) || 0);
    setColor(t.color_sugerido || '#ef4444');
    setShowModal(true);
  };

  const handleSave = async () => {
    if (!nombre.trim() || precio < 0) return;
    try {
      setSaving(true);
      if (editingId) {
        await api.updateTratamiento(editingId, {
          codigo: codigo.trim(),
          nombre: nombre.trim(),
          categoria,
          precio,
          color_sugerido: color,
        });
      } else {
        await api.createTratamiento({
          codigo: codigo.trim(),
          nombre: nombre.trim(),
          categoria,
          precio,
          color_sugerido: color,
        });
      }
      setShowModal(false);
      onRefresh();
    } catch (err: any) {
      console.error('Error al guardar tratamiento:', err);
      toast.error(err.message || 'No se pudo guardar el procedimiento.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (t: Tratamiento) => {
    const ok = await confirmAction({
      title: 'Eliminar procedimiento',
      message: `¿Eliminar el procedimiento "${t.nombre}" del catálogo?`,
      confirmLabel: 'Eliminar',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await api.deleteTratamiento(t.id);
      toast.success('Procedimiento eliminado del catálogo.');
      onRefresh();
    } catch (err: any) {
      toast.error(err.message || 'No se pudo eliminar el procedimiento.');
    }
  };

  return (
    <div className="bg-white rounded-2xl shadow-xl border border-slate-200 overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center space-x-3">
          <div className="w-9 h-9 rounded-xl bg-teal-100 text-teal-700 flex items-center justify-center font-bold">
            <Stethoscope size={22} />
          </div>
          <div>
            <h2 className="text-xl font-black text-slate-800">Catálogo de Tratamientos</h2>
            <p className="text-xs text-slate-500">Edita nombres, categorías y precios base para el odontograma y presupuestos</p>
          </div>
        </div>

        <div className="flex items-center space-x-3">
          <button
            type="button"
            onClick={openNewModal}
            className="px-4 py-2 bg-gradient-to-r from-teal-500 to-cyan-500 text-white text-xs font-bold rounded-xl shadow-sm flex items-center space-x-1.5"
          >
            <Plus size={16} />
            <span>+ Tratamiento</span>
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg"
            >
              <X size={20} />
            </button>
          )}
        </div>
      </div>

      <div className="overflow-x-auto max-h-[70vh]">
        <table className="w-full text-left text-xs text-slate-700">
          <thead className="bg-[#48cae4] text-slate-900 font-bold text-[11px] sticky top-0">
            <tr>
              <th className="py-3 px-4 w-12">#</th>
              <th className="py-3 px-4">Código</th>
              <th className="py-3 px-4">Nombre del Procedimiento</th>
              <th className="py-3 px-4">Especialidad / Categoría</th>
              <th className="py-3 px-4 text-right">Precio Base ($ MXN)</th>
              <th className="py-3 px-4 text-center">Color</th>
              <th className="py-3 px-4 text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 font-medium">
            {tratamientos.map((t, idx) => (
              <tr key={t.id} className="hover:bg-cyan-50/50 transition-colors">
                <td className="py-3 px-4 text-slate-400 font-semibold">{idx + 1}</td>
                <td className="py-3 px-4 font-mono font-bold text-cyan-800">{t.codigo}</td>
                <td className="py-3 px-4 font-bold text-slate-900">{t.nombre}</td>
                <td className="py-3 px-4 text-slate-600">{t.categoria}</td>
                <td className="py-3 px-4 text-right font-mono font-bold text-slate-900 text-sm">
                  ${Number(t.precio).toFixed(2)}
                </td>
                <td className="py-3 px-4 text-center">
                  <span
                    className="inline-block w-4 h-4 rounded-full border border-slate-300 shadow-sm"
                    style={{ backgroundColor: t.color_sugerido || '#ef4444' }}
                  />
                </td>
                <td className="py-3 px-4 text-right space-x-1 whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => openEditModal(t)}
                    className="p-1.5 text-slate-500 hover:text-cyan-700 hover:bg-cyan-50 rounded-lg transition-colors"
                    title="Editar nombre o precio"
                  >
                    <Edit2 size={14} />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(t)}
                    className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                    title="Eliminar procedimiento"
                  >
                    <Trash2 size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showModal && (
        <div className="fixed inset-0 bg-slate-900/40 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 max-w-md w-full p-6 space-y-4">
            <h3 className="font-bold text-base text-slate-800">
              {editingId ? 'Editar Procedimiento Dental' : 'Nuevo Tratamiento Dental'}
            </h3>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Código</label>
                <input
                  type="text"
                  value={codigo}
                  onChange={(e) => setCodigo(e.target.value)}
                  className="w-full text-xs font-mono font-bold border border-slate-300 rounded-lg p-2"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">Nombre *</label>
                <input
                  type="text"
                  placeholder="Ej. Resina 1 Superficie"
                  value={nombre}
                  onChange={(e) => setNombre(e.target.value)}
                  className="w-full text-xs border border-slate-300 rounded-lg p-2"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2">
                <label className="block text-xs font-bold text-slate-700 mb-1">Categoría</label>
                <select
                  value={categoria}
                  onChange={(e) => setCategoria(e.target.value)}
                  className="w-full text-xs border border-slate-300 rounded-lg p-2"
                >
                  <option value="Operatoria">Operatoria</option>
                  <option value="Odontopediatría">Odontopediatría</option>
                  <option value="Endodoncia">Endodoncia</option>
                  <option value="Prótesis">Prótesis</option>
                  <option value="Cirugía">Cirugía</option>
                  <option value="Preventiva">Preventiva</option>
                  <option value="Prevención">Prevención</option>
                  <option value="Ortodoncia">Ortodoncia</option>
                  <option value="Periodoncia">Periodoncia</option>
                  <option value="Estética">Estética</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">Color</label>
                <input
                  type="color"
                  value={color}
                  onChange={(e) => setColor(e.target.value)}
                  className="w-full h-9 rounded-lg border border-slate-300 cursor-pointer"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">Precio Base ($ MXN) *</label>
              <input
                type="number"
                step="10"
                min="0"
                value={precio}
                onChange={(e) => setPrecio(parseFloat(e.target.value) || 0)}
                className="w-full text-sm font-mono font-bold border border-slate-300 rounded-lg p-2.5"
              />
            </div>
            <div className="flex justify-end space-x-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={handleSave}
                className="px-4 py-2 text-xs font-bold bg-teal-600 text-white hover:bg-teal-700 rounded-lg shadow-sm disabled:opacity-50"
              >
                {saving ? 'Guardando...' : editingId ? 'Guardar Cambios' : 'Guardar Tratamiento'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
