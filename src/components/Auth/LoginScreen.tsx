import React, { useState } from 'react';
import { ClinicaConfig, UserAccount } from '../../types';
import { api, isDemoHost, isLocalDemo } from '../../services/api';
import { KonenekohIsotipo, hasCustomClinicLogo } from '../UI/KonenekohIsotipo';
import { 
  Lock, User, Eye, EyeOff, ShieldCheck, ArrowRight, 
  Sparkles, Stethoscope, Calendar, DollarSign, Printer
} from 'lucide-react';

interface LoginScreenProps {
  clinicaConfig: ClinicaConfig;
  onLoginSuccess: (user: UserAccount) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  clinicaConfig,
  onLoginSuccess,
}) => {
  const [username, setUsername] = useState<string>('');
  const [password, setPassword] = useState<string>('');
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleDemoLogin = async (demoUser: 'raguilar' | 'dra.rebeca' | 'recepcion') => {
    try {
      setLoading(true);
      setErrorMsg(null);
      const user = await api.login(demoUser, 'Ab123456');
      onLoginSuccess(user);
    } catch (err: any) {
      setErrorMsg(err.message || 'No se pudo iniciar la demo.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) {
      setErrorMsg('Por favor ingresa usuario y contraseña.');
      return;
    }

    try {
      setLoading(true);
      setErrorMsg(null);
      const user = await api.login(username.trim(), password);
      onLoginSuccess(user);
    } catch (err: any) {
      setErrorMsg(err.message || 'Error al autenticar. Verifica tus credenciales.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#e0f2fe] via-[#f0f9ff] to-[#ecfeff] flex flex-col justify-center items-center p-4 sm:p-6 select-none">
      
      {/* Background Decorative Blur Orbs */}
      <div className="fixed top-12 left-12 w-72 h-72 bg-cyan-300/30 rounded-full blur-3xl pointer-events-none" />
      <div className="fixed bottom-12 right-12 w-96 h-96 bg-teal-300/30 rounded-full blur-3xl pointer-events-none" />

      <div className="w-full max-w-md relative z-10 space-y-6">
        
        {/* Clinic Identity Header */}
        <div className="text-center space-y-2">
          <div className="inline-flex items-center justify-center p-2.5 bg-white rounded-3xl shadow-lg border border-cyan-100 mb-2">
            {hasCustomClinicLogo(clinicaConfig.logotipo_url) ? (
              <img
                src={clinicaConfig.logotipo_url}
                alt={clinicaConfig.nombre_comercial}
                className="w-16 h-16 object-contain rounded-2xl"
              />
            ) : (
              <KonenekohIsotipo
                variant="badge"
                primaryColor={clinicaConfig.color_primario}
                className="w-16 h-16"
                title={clinicaConfig.nombre_comercial || 'KoneneKoh Dental'}
              />
            )}
          </div>

          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
            {clinicaConfig.nombre_comercial || 'KoneneKoh Dental'}
          </h1>
          <p className="text-xs sm:text-sm font-semibold text-cyan-700">
            {clinicaConfig.eslogan || 'Sistema Odontológico Integral'}
          </p>
        </div>

        {/* Login Card */}
        <div className="bg-white/95 backdrop-blur-xl rounded-3xl p-6 sm:p-8 shadow-2xl border border-white/80 space-y-6">
          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-base font-black text-slate-800">
              Inicio de Sesión
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Ingresa tus credenciales para acceder a tu estación clínica
            </p>
          </div>

          {errorMsg && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-2xl text-xs font-semibold flex items-center space-x-2 animate-in fade-in">
              <span className="text-base">⚠️</span>
              <span>{errorMsg}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Usuario del Sistema
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <User size={16} />
                </div>
                <input
                  type="text"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Ingresa tu usuario"
                  className="w-full pl-10 pr-4 py-2.5 text-xs bg-slate-50 focus:bg-white border border-slate-200 focus:border-cyan-500 rounded-2xl focus:outline-none focus:ring-2 focus:ring-cyan-500/20 font-medium text-slate-800 transition-all"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1.5">
                Contraseña
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
                  <Lock size={16} />
                </div>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-10 pr-10 py-2.5 text-xs bg-slate-50 focus:bg-white border border-slate-200 focus:border-cyan-500 rounded-2xl focus:outline-none focus:ring-2 focus:ring-cyan-500/20 font-medium text-slate-800 transition-all"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600"
                >
                  {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 px-4 bg-gradient-to-r from-[#0077b6] via-[#0096c7] to-[#00b4d8] hover:from-[#023e8a] hover:to-[#0077b6] text-white font-black text-xs rounded-2xl shadow-lg shadow-cyan-900/20 flex items-center justify-center space-x-2 active:scale-[0.99] transition-all disabled:opacity-50"
            >
              {loading ? (
                <div className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full" />
              ) : (
                <>
                  <span>Ingresar al Sistema</span>
                  <ArrowRight size={15} />
                </>
              )}
            </button>

            {isDemoHost && (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <p className="text-[11px] font-bold text-slate-500 text-center">
                  {isLocalDemo
                    ? 'Acceso rápido — Demo Local Editable'
                    : 'Acceso rápido de Demostración (Solo Lectura)'}
                </p>
                <div className={`grid gap-2 ${isLocalDemo ? 'grid-cols-3' : 'grid-cols-2'}`}>
                  {isLocalDemo && (
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => handleDemoLogin('raguilar')}
                      className="py-2 px-2 rounded-xl border border-emerald-200 bg-emerald-50/80 hover:bg-emerald-100 text-emerald-900 font-bold text-[11px] transition-colors"
                    >
                      Demo Admin
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleDemoLogin('dra.rebeca')}
                    className="py-2 px-2 rounded-xl border border-cyan-200 bg-cyan-50/80 hover:bg-cyan-100 text-cyan-900 font-bold text-[11px] transition-colors"
                  >
                    Demo Médico
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => handleDemoLogin('recepcion')}
                    className="py-2 px-2 rounded-xl border border-purple-200 bg-purple-50/80 hover:bg-purple-100 text-purple-900 font-bold text-[11px] transition-colors"
                  >
                    Demo Recepción
                  </button>
                </div>
              </div>
            )}
          </form>
        </div>

        {/* Footer info & Security notes */}
        <div className="text-center space-y-1 text-xs text-slate-500">
          <p className="flex items-center justify-center space-x-1.5 text-[11px] font-semibold text-slate-600">
            <ShieldCheck size={14} className="text-emerald-600" />
            <span>Acceso Seguro y Roles Clínicos Sanitarios</span>
          </p>
          <p className="text-[10px] text-slate-400">
            KoneneKoh Smile Maker Pro • C+Tera Dental Cloud
          </p>
        </div>

      </div>

    </div>
  );
};
