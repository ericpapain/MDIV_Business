// src/pages/business/BusinessOrganization.tsx
// Consultation et mise à jour des informations de son organisation + aperçu lecture seule des permissions MDIV

import React, { useState, useEffect, useMemo } from 'react';
import { Building2, Save, Shield, Loader2, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';
import { useBusinessAuth } from '@/contexts/BusinessAuthContext';
import { GENERAL_PERMISSIONS_CATALOG, EVENT_MODULES_CATALOG } from '@/types/organization';

export default function BusinessOrganization() {
  const { organization, permissions, getAuthHeaders, refreshSession } = useBusinessAuth();
  const [saving, setSaving] = useState(false);

  const activeGeneralAccess = useMemo(
    () => GENERAL_PERMISSIONS_CATALOG.filter((item) => Boolean(permissions?.general?.[item.key]?.can_view)),
    [permissions]
  );

  const activeEventModules = useMemo(() => {
    if (!permissions?.general?.events?.can_view) return [];
    return EVENT_MODULES_CATALOG.filter((mod) => Boolean(permissions?.event_modules?.[mod.key]?.can_view));
  }, [permissions]);
  const [form, setForm] = useState({
    contact_name: '',
    phone: '',
    address: '',
    country: 'France',
    description: '',
    logo_url: '',
  });

  useEffect(() => {
    if (organization) {
      setForm({
        contact_name: organization.contact_name || '',
        phone: organization.phone || '',
        address: organization.address || '',
        country: organization.country || 'France',
        description: organization.description || '',
        logo_url: organization.logo_url || '',
      });
    }
  }, [organization]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch('/api/business.php?action=organization', {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify(form),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Erreur mise à jour');
      await refreshSession();
      toast.success('Informations de votre organisation mises à jour.');
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8">
      <div className="border-b border-slate-800 pb-5">
        <div className="text-[11px] uppercase tracking-[0.2em] text-gold font-bold flex items-center gap-2 mb-1">
          <Building2 size={13} /> Fiche Organisation
        </div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">{organization?.name}</h1>
        <p className="text-xs text-slate-400 mt-1">
          Mettez à jour vos coordonnées et consultez les autorisations attribuées par MDIV Network.
        </p>
      </div>

      <form onSubmit={handleSave} className="rounded-2xl border border-slate-800 bg-[#0c1014] p-6 space-y-5 text-xs">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-slate-300 font-semibold mb-1.5">Nom de l&apos;organisation (géré par MDIV)</label>
            <input
              type="text"
              disabled
              value={organization?.name || ''}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/60 border border-slate-800 text-slate-400 cursor-not-allowed"
            />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1.5">Email professionnel (géré par MDIV)</label>
            <input
              type="text"
              disabled
              value={organization?.email || ''}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/60 border border-slate-800 text-slate-400 cursor-not-allowed"
            />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1.5">Nom du responsable</label>
            <input
              type="text"
              value={form.contact_name}
              onChange={(e) => setForm({ ...form, contact_name: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#07090b] border border-slate-700 focus:border-gold outline-none text-white"
            />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1.5">Téléphone</label>
            <input
              type="text"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#07090b] border border-slate-700 focus:border-gold outline-none text-white"
            />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1.5">Adresse</label>
            <input
              type="text"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#07090b] border border-slate-700 focus:border-gold outline-none text-white"
            />
          </div>
          <div>
            <label className="block text-slate-300 font-semibold mb-1.5">Pays</label>
            <input
              type="text"
              value={form.country}
              onChange={(e) => setForm({ ...form, country: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#07090b] border border-slate-700 focus:border-gold outline-none text-white"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block text-slate-300 font-semibold mb-1.5">Description</label>
            <textarea
              rows={3}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#07090b] border border-slate-700 focus:border-gold outline-none text-white"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 text-slate-950 font-bold text-xs uppercase tracking-wider flex items-center gap-2 cursor-pointer"
          >
            {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
            Enregistrer les coordonnées
          </button>
        </div>
      </form>

      {/* Liste épurée uniquement des accès activés (aucun module non autorisé ni détail de matrice) */}
      <div className="rounded-2xl border border-slate-800 bg-[#0c1014] p-6 space-y-4">
        <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
          <Shield size={17} className="text-gold" /> Vos accès activés
        </h2>

        {activeGeneralAccess.length === 0 && activeEventModules.length === 0 ? (
          <p className="text-xs text-slate-400">
            Aucun module n&apos;est encore activé pour votre organisation.
          </p>
        ) : (
          <div className="space-y-4">
            {activeGeneralAccess.length > 0 && (
              <div className="flex flex-wrap gap-2">
                {activeGeneralAccess.map((item) => (
                  <span
                    key={item.key}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gold/10 border border-gold/30 text-xs font-semibold text-gold-light"
                  >
                    <CheckCircle2 size={13} className="text-gold shrink-0" />
                    {item.label}
                  </span>
                ))}
              </div>
            )}

            {activeEventModules.length > 0 && (
              <div className="pt-3 border-t border-slate-800/80 space-y-2">
                <div className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                  Modules événementiels activés
                </div>
                <div className="flex flex-wrap gap-2">
                  {activeEventModules.map((mod) => (
                    <span
                      key={mod.key}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs font-semibold text-emerald-300"
                    >
                      <CheckCircle2 size={13} className="text-emerald-400 shrink-0" />
                      {mod.label}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
