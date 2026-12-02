// src/components/business/BusinessLayout.tsx
// Espace Business noir & or MDIV — Menu dynamique construit à partir des permissions réelles

import React, { useEffect, useState } from 'react';
import { NavLink, Outlet, Link, useNavigate, useLocation } from 'react-router-dom';
import {
  LayoutDashboard,
  Calendar,
  Coffee,
  CalendarCheck,
  Building2,
  Settings,
  LogOut,
  Loader2,
  Menu,
  X,
  ArrowLeft,
  ShieldAlert,
  Lock,
} from 'lucide-react';
import { useBusinessAuth } from '@/contexts/BusinessAuthContext';
import { toast } from 'sonner';

export function BusinessLayout() {
  const {
    isAuthenticated,
    isLoading,
    user,
    organization,
    suspendedReason,
    logout,
    refreshSession,
    hasGeneralPermission,
  } = useBusinessAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!isLoading && !isAuthenticated && !suspendedReason) {
      navigate('/business/login', { replace: true });
    }
  }, [isLoading, isAuthenticated, suspendedReason, navigate]);

  // Rafraîchir les permissions live à chaque changement de page
  useEffect(() => {
    if (isAuthenticated) {
      refreshSession();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location.pathname]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#07090b] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-gold" />
      </div>
    );
  }

  if (suspendedReason) {
    return (
      <div className="min-h-screen bg-[#07090b] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-amber-500/40 bg-[#0d1115] p-8 text-center space-y-4 shadow-2xl">
          <div className="w-14 h-14 rounded-full bg-amber-500/10 border border-amber-500/30 flex items-center justify-center mx-auto">
            <ShieldAlert className="text-amber-400 w-7 h-7" />
          </div>
          <h1 className="font-display text-xl font-bold text-white">Compte suspendu</h1>
          <p className="text-sm text-slate-300 leading-relaxed">{suspendedReason}</p>
          <div className="pt-2 flex justify-center gap-3">
            <Link
              to="/business/login"
              className="px-4 py-2 rounded-lg bg-gold text-slate-950 font-bold text-xs uppercase tracking-wider"
            >
              Retour connexion
            </Link>
            <Link to="/" className="px-4 py-2 rounded-lg border border-slate-700 text-slate-300 text-xs">
              Site MDIV
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!isAuthenticated || !organization || !user) return null;

  // Construction dynamique stricte du menu selon les permissions réelles attribuées par MDIV
  const navItems = [
    { to: '/business', label: 'Tableau de bord', icon: LayoutDashboard, end: true, visible: true },
    {
      to: '/business/events',
      label: 'Mes Événements',
      icon: Calendar,
      end: false,
      visible: hasGeneralPermission('events', 'view'),
    },
    {
      to: '/business/cafe-rencontre',
      label: 'Café Rencontre',
      icon: Coffee,
      end: true,
      visible: hasGeneralPermission('cafe_rencontre', 'view'),
    },
    {
      to: '/business/cafe-rencontre/demandes',
      label: 'Demandes RDV Café',
      icon: CalendarCheck,
      end: false,
      visible: hasGeneralPermission('cafe_rencontre_requests', 'view'),
    },
    { to: '/business/organization', label: 'Mon Organisation', icon: Building2, end: false, visible: true },
    { to: '/business/settings', label: 'Paramètres & Sécurité', icon: Settings, end: false, visible: true },
  ].filter((item) => item.visible);

  const handleLogout = async () => {
    await logout();
    toast.success('Vous êtes déconnecté de votre espace Business.');
    navigate('/business/login');
  };

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-[#07090b] text-slate-100">
      {/* Header Mobile */}
      <div className="md:hidden sticky top-0 z-50 h-14 px-4 bg-[#0b0e12] border-b border-gold/20 flex items-center justify-between">
        <div className="flex items-center gap-2.5 min-w-0">
          {organization.logo_url ? (
            <img src={organization.logo_url} alt={organization.name} className="w-7 h-7 rounded-md object-cover border border-gold/30" />
          ) : (
            <div className="w-7 h-7 rounded-md bg-gold/15 border border-gold/30 flex items-center justify-center">
              <Building2 size={14} className="text-gold" />
            </div>
          )}
          <span className="font-display text-sm font-semibold truncate">{organization.name}</span>
        </div>
        <button type="button" onClick={() => setMobileOpen(!mobileOpen)} className="p-2 text-slate-300 hover:text-gold">
          {mobileOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>

      {/* Sidebar Business Premium */}
      <aside
        className={`${mobileOpen ? 'flex' : 'hidden'} md:flex w-full md:w-[264px] shrink-0 flex-col border-r border-gold/15 bg-[#0b0e12] md:sticky md:top-0 md:h-screen z-40`}
      >
        <div className="p-5 border-b border-gold/15">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl border border-gold/35 bg-black flex items-center justify-center overflow-hidden shrink-0 shadow-inner">
              {organization.logo_url ? (
                <img src={organization.logo_url} alt={organization.name} className="w-full h-full object-cover" />
              ) : (
                <Building2 size={20} className="text-gold" />
              )}
            </div>
            <div className="min-w-0">
              <div className="text-[10px] uppercase tracking-[0.2em] text-gold font-bold">Espace Business</div>
              <div className="font-display text-sm font-bold text-white truncate">{organization.name}</div>
              <div className="text-[11px] text-slate-400 truncate">{user.first_name} {user.last_name}</div>
            </div>
          </div>
          <Link
            to="/"
            className="mt-3.5 inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.18em] text-slate-400 hover:text-gold transition-colors"
          >
            <ArrowLeft size={10} /> Retour au site MDIV
          </Link>
        </div>

        {/* Bandeau changement de mot de passe provisoire */}
        {user.must_change_password && (
          <div className="mx-3 mt-3 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 flex items-start gap-2">
            <Lock size={13} className="text-amber-400 shrink-0 mt-0.5" />
            <div>
              Mot de passe provisoire actif.{' '}
              <Link to="/business/settings" className="underline font-bold text-amber-300">
                Modifier maintenant
              </Link>
            </div>
          </div>
        )}

        <nav className="p-3 space-y-1 flex-1 overflow-y-auto">
          {navItems.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `relative flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[13px] transition-all ${
                  isActive
                    ? 'bg-gradient-to-r from-gold/15 to-transparent text-gold-light font-semibold border border-gold/25'
                    : 'text-slate-300/80 hover:bg-white/5 hover:text-white font-medium border border-transparent'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  {isActive && <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r-full bg-gold" />}
                  <item.icon size={16} className={isActive ? 'text-gold' : 'text-slate-400'} />
                  <span>{item.label}</span>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="p-3 border-t border-gold/15 mt-auto">
          <div className="px-3 py-2 mb-2 rounded-lg bg-white/[0.02] border border-white/5 text-[10px] text-slate-400">
            Plateforme gérée par <span className="text-gold font-semibold">MDIV Network</span> · Données cloisonnées
          </div>
          <button
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2.5 px-3.5 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-red-400 hover:bg-red-500/10 transition-colors cursor-pointer"
          >
            <LogOut size={14} /> Déconnexion
          </button>
        </div>
      </aside>

      {/* Contenu principal */}
      <main className="flex-1 min-w-0 overflow-x-hidden">
        <div className="p-4 sm:p-6 md:p-8 max-w-7xl mx-auto">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
