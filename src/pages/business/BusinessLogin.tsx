// src/pages/business/BusinessLogin.tsx
// Connexion sécurisée de l'espace Business d'organisation (/business/login)

import React, { useState, useEffect } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { Building2, Mail, Lock, Loader2, ArrowRight, ShieldCheck, KeyRound } from 'lucide-react';
import { toast } from 'sonner';
import { useBusinessAuth } from '@/contexts/BusinessAuthContext';

export default function BusinessLogin() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showForgot, setShowForgot] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotSending, setForgotSending] = useState(false);

  const navigate = useNavigate();
  const { isAuthenticated, login } = useBusinessAuth();

  useEffect(() => {
    if (isAuthenticated) {
      navigate('/business', { replace: true });
    }
  }, [isAuthenticated, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/business_auth.php?action=login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        setErrorMsg(json.error || 'Identifiants incorrects.');
        return;
      }
      login({
        token: json.token,
        user: json.user,
        organization: json.organization,
        permissions: json.permissions,
      });
      toast.success(`Bienvenue sur l'espace Business — ${json.organization?.name}`);
      if (json.user?.must_change_password) {
        navigate('/business/settings');
      } else {
        navigate('/business');
      }
    } catch {
      setErrorMsg('Impossible de joindre le serveur. Veuillez réessayer.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setForgotSending(true);
    try {
      const res = await fetch('/api/business_auth.php?action=forgot_password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: forgotEmail.trim() }),
      });
      const json = await res.json();
      toast.success(json.message || 'Demande envoyée.');
      setShowForgot(false);
    } catch {
      toast.error('Erreur lors de la demande.');
    } finally {
      setForgotSending(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#07090b] text-slate-100 flex items-center justify-center p-4 relative overflow-hidden">
      {/* Halos or subtils */}
      <div className="absolute -top-32 -left-32 w-[420px] h-[420px] rounded-full bg-gold/10 blur-[120px] pointer-events-none" />
      <div className="absolute -bottom-32 -right-32 w-[420px] h-[420px] rounded-full bg-amber-500/10 blur-[120px] pointer-events-none" />

      <div className="w-full max-w-md relative z-10">
        <div className="rounded-2xl border border-gold/25 bg-[#0c1014]/95 backdrop-blur-xl p-8 shadow-2xl">
          <div className="flex flex-col items-center text-center mb-7">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-gold/20 to-amber-500/5 border border-gold/35 flex items-center justify-center mb-4 shadow-lg shadow-gold/10">
              <Building2 className="text-gold w-7 h-7" />
            </div>
            <div className="text-[10px] uppercase tracking-[0.25em] text-gold font-bold mb-1">
              MDIV Network · Portail Organisations
            </div>
            <h1 className="font-display text-2xl font-bold text-white">Espace Business</h1>
            <p className="text-xs text-slate-400 mt-1.5">
              Connectez-vous avec les identifiants communiqués par l&apos;administration MDIV.
            </p>
          </div>

          {errorMsg && (
            <div className="mb-5 p-3.5 rounded-xl bg-red-500/10 border border-red-500/30 text-xs text-red-300">
              {errorMsg}
            </div>
          )}

          {!showForgot ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-[11px] uppercase tracking-wider text-slate-300 font-semibold mb-1.5">
                  Adresse électronique professionnelle
                </label>
                <div className="relative">
                  <Mail size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gold/70" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="responsable@organisation.com"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#07090b] border border-slate-700/80 focus:border-gold outline-none text-sm text-white"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-[11px] uppercase tracking-wider text-slate-300 font-semibold">
                    Mot de passe
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowForgot(true)}
                    className="text-[11px] text-gold hover:text-gold-light underline"
                  >
                    Mot de passe oublié ?
                  </button>
                </div>
                <div className="relative">
                  <Lock size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gold/70" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-[#07090b] border border-slate-700/80 focus:border-gold outline-none text-sm text-white"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full mt-2 py-3 rounded-xl bg-gradient-to-r from-amber-500 via-amber-400 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 font-extrabold text-xs uppercase tracking-[0.18em] shadow-lg shadow-amber-500/20 flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-60"
              >
                {loading ? (
                  <Loader2 size={16} className="animate-spin" />
                ) : (
                  <>
                    Accéder à mon espace <ArrowRight size={15} />
                  </>
                )}
              </button>
            </form>
          ) : (
            <form onSubmit={handleForgot} className="space-y-4">
              <div className="p-3 rounded-xl bg-gold/5 border border-gold/20 text-xs text-slate-300 flex items-start gap-2">
                <KeyRound size={15} className="text-gold shrink-0 mt-0.5" />
                <span>Saisissez votre adresse e-mail Business pour demander la réinitialisation de votre mot de passe.</span>
              </div>
              <input
                type="email"
                required
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
                placeholder="responsable@organisation.com"
                className="w-full px-4 py-2.5 rounded-xl bg-[#07090b] border border-slate-700/80 focus:border-gold outline-none text-sm text-white"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setShowForgot(false)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-700 text-xs font-semibold text-slate-300"
                >
                  Retour
                </button>
                <button
                  type="submit"
                  disabled={forgotSending}
                  className="flex-1 py-2.5 rounded-xl bg-gold text-slate-950 font-bold text-xs uppercase"
                >
                  {forgotSending ? 'Envoi...' : 'Réinitialiser'}
                </button>
              </div>
            </form>
          )}

          <div className="mt-7 pt-5 border-t border-slate-800/80 flex items-center justify-between text-[11px] text-slate-400">
            <span className="flex items-center gap-1.5">
              <ShieldCheck size={13} className="text-emerald-400" /> Accès cloisonné &amp; sécurisé
            </span>
            <Link to="/" className="hover:text-gold transition-colors">
              Retour au site
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
