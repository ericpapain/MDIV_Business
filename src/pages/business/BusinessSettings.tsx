// src/pages/business/BusinessSettings.tsx
// Paramètres du compte Business & changement de mot de passe provisoire / régulier

import React, { useState } from 'react';
import { Settings, KeyRound, ShieldCheck, Loader2, AlertTriangle } from 'lucide-react';
import { toast } from 'sonner';
import { useBusinessAuth } from '@/contexts/BusinessAuthContext';

export default function BusinessSettings() {
  const { user, getAuthHeaders, refreshSession } = useBusinessAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [saving, setSaving] = useState(false);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error('Le nouveau mot de passe doit contenir au moins 8 caractères.');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('Les deux mots de passe ne correspondent pas.');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch('/api/business_auth.php?action=change_password', {
        method: 'POST',
        headers: getAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify({
          current_password: currentPassword,
          new_password: newPassword,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) throw new Error(json.error || 'Erreur changement de mot de passe');
      toast.success('Votre mot de passe a été mis à jour avec succès !');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      await refreshSession();
    } catch (err: any) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6 max-w-2xl">
      <div className="border-b border-slate-800 pb-5">
        <div className="text-[11px] uppercase tracking-[0.2em] text-gold font-bold flex items-center gap-2 mb-1">
          <Settings size={13} /> Sécurité du compte
        </div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">Paramètres Business</h1>
        <p className="text-xs text-slate-400 mt-1">
          Connecté en tant que <strong className="text-white">{user?.email}</strong> ({user?.role})
        </p>
      </div>

      {user?.must_change_password && (
        <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200 flex items-start gap-3">
          <AlertTriangle size={18} className="text-amber-400 shrink-0 mt-0.5" />
          <div>
            <strong className="text-amber-300">Changement de mot de passe recommandé :</strong> vous utilisez actuellement un mot de passe provisoire généré par MDIV. Veuillez définir un mot de passe personnel ci-dessous.
          </div>
        </div>
      )}

      <form onSubmit={handleChangePassword} className="rounded-2xl border border-slate-800 bg-[#0c1014] p-6 space-y-4 text-xs">
        <h2 className="font-display text-base font-bold text-white flex items-center gap-2">
          <KeyRound size={16} className="text-gold" /> Modifier mon mot de passe
        </h2>

        <div>
          <label className="block text-slate-300 font-semibold mb-1.5">Mot de passe actuel (ou provisoire)</label>
          <input
            type="password"
            required
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#07090b] border border-slate-700 focus:border-gold outline-none text-white"
          />
        </div>

        <div>
          <label className="block text-slate-300 font-semibold mb-1.5">Nouveau mot de passe (8 caractères minimum)</label>
          <input
            type="password"
            required
            minLength={8}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#07090b] border border-slate-700 focus:border-gold outline-none text-white"
          />
        </div>

        <div>
          <label className="block text-slate-300 font-semibold mb-1.5">Confirmer le nouveau mot de passe</label>
          <input
            type="password"
            required
            minLength={8}
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="w-full px-3.5 py-2.5 rounded-xl bg-[#07090b] border border-slate-700 focus:border-gold outline-none text-white"
          />
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-yellow-500 text-slate-950 font-bold text-xs uppercase tracking-wider flex items-center gap-2 cursor-pointer"
        >
          {saving ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
          Mettre à jour le mot de passe
        </button>
      </form>
    </div>
  );
}
