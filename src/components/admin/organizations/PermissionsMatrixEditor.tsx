// src/components/admin/organizations/PermissionsMatrixEditor.tsx
// Matrice granulaire des 17 permissions générales + 8 modules événementiels + 5 actions

import React from 'react';
import { Shield, Calendar, CheckSquare, Square, Lock, Info, Eye, PlusCircle, Pencil, Trash2, Download } from 'lucide-react';
import {
  GENERAL_PERMISSIONS_CATALOG,
  EVENT_MODULES_CATALOG,
  EMPTY_PERMISSION_FLAGS,
  type GeneralPermissionKey,
  type EventModulePermissionKey,
  type PermissionAction,
  type PermissionFlags,
  type OrganizationPermissionsMatrix,
} from '@/types/organization';

interface PermissionsMatrixEditorProps {
  value: OrganizationPermissionsMatrix;
  onChange: (next: OrganizationPermissionsMatrix) => void;
  readOnly?: boolean;
}

const ACTION_COLUMNS: {
  key: PermissionAction;
  field: keyof PermissionFlags;
  label: string;
  short: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}[] = [
  { key: 'view', field: 'can_view', label: 'Consultation', short: 'Voir', icon: Eye },
  { key: 'create', field: 'can_create', label: 'Création', short: 'Créer', icon: PlusCircle },
  { key: 'edit', field: 'can_edit', label: 'Modification', short: 'Éditer', icon: Pencil },
  { key: 'delete', field: 'can_delete', label: 'Suppression', short: 'Suppr.', icon: Trash2 },
  { key: 'export', field: 'can_export', label: 'Exportation', short: 'Export', icon: Download },
];

export function PermissionsMatrixEditor({ value, onChange, readOnly = false }: PermissionsMatrixEditorProps) {
  const eventsEnabled = Boolean(value.general?.events?.can_view);

  const toggleGeneral = (permKey: GeneralPermissionKey, field: keyof PermissionFlags) => {
    if (readOnly) return;
    const current = { ...(value.general[permKey] || EMPTY_PERMISSION_FLAGS) };
    const nextVal = !current[field];
    current[field] = nextVal;

    // Si on décoche "Consultation", on décoche aussi les droits d'écriture/export de cette ligne
    if (field === 'can_view' && !nextVal) {
      current.can_create = false;
      current.can_edit = false;
      current.can_delete = false;
      current.can_export = false;
    } else if (field !== 'can_view' && nextVal) {
      // Un droit d'action implique la consultation
      current.can_view = true;
    }

    onChange({
      ...value,
      general: {
        ...value.general,
        [permKey]: current,
      },
    });
  };

  const toggleEventModule = (modKey: EventModulePermissionKey, field: keyof PermissionFlags) => {
    if (readOnly) return;
    const current = { ...(value.event_modules[modKey] || EMPTY_PERMISSION_FLAGS) };
    const nextVal = !current[field];
    current[field] = nextVal;

    if (field === 'can_view' && !nextVal) {
      current.can_create = false;
      current.can_edit = false;
      current.can_delete = false;
      current.can_export = false;
    } else if (field !== 'can_view' && nextVal) {
      current.can_view = true;
    }

    onChange({
      ...value,
      event_modules: {
        ...value.event_modules,
        [modKey]: current,
      },
    });
  };

  const toggleRowAll = (
    scope: 'general' | 'event_modules',
    key: string,
    currentlyAny: boolean
  ) => {
    if (readOnly) return;
    const nextFlags: PermissionFlags = currentlyAny
      ? { ...EMPTY_PERMISSION_FLAGS }
      : { can_view: true, can_create: true, can_edit: true, can_delete: true, can_export: true };

    if (scope === 'general') {
      onChange({
        ...value,
        general: { ...value.general, [key]: nextFlags },
      });
    } else {
      onChange({
        ...value,
        event_modules: { ...value.event_modules, [key]: nextFlags },
      });
    }
  };

  return (
    <div className="space-y-8">
      {/* Avertissement principe de moindre privilège */}
      <div className="flex items-start gap-3 p-3.5 rounded-lg bg-amber-500/10 border border-amber-500/25 text-xs text-amber-200/90">
        <Info size={16} className="text-amber-400 shrink-0 mt-0.5" />
        <div>
          <strong className="text-amber-300">Principe de moindre privilège :</strong> par défaut, aucun droit n&apos;est attribué.
          Chaque permission est contrôlée côté serveur à chaque requête API. Accorder la consultation n&apos;accorde jamais la modification, la suppression ni l&apos;exportation.
        </div>
      </div>

      {/* 1. MATRICE DES 17 PERMISSIONS GÉNÉRALES */}
      <div className="rounded-xl border border-border/80 bg-card/50 overflow-hidden">
        <div className="px-4 py-3 border-b border-border/70 bg-muted/20 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Shield size={16} className="text-gold" />
            <h3 className="text-sm font-semibold text-foreground">Permissions générales (17 rubriques)</h3>
          </div>
          <span className="text-[11px] text-muted-foreground">Contrôle indépendant par action</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="border-b border-gold/30 text-[11px] uppercase tracking-wider bg-[#121720]">
                <th className="py-3 px-4 font-bold">
                  <span className="text-amber-300">Rubrique</span>
                </th>
                {ACTION_COLUMNS.map((col) => (
                  <th key={col.key} className="py-3 px-2 text-center font-bold w-24">
                    <span className="inline-flex flex-col items-center gap-1 text-slate-100">
                      <col.icon size={13} className="text-gold" />
                      <span>{col.label}</span>
                    </span>
                  </th>
                ))}
                {!readOnly && (
                  <th className="py-3 px-3 text-center font-bold w-16">
                    <span className="text-amber-300">Tout</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody className="divide-y divide-border/40 text-xs">
              {GENERAL_PERMISSIONS_CATALOG.map((item, idx) => {
                const flags = value.general?.[item.key] || EMPTY_PERMISSION_FLAGS;
                const hasAny = flags.can_view || flags.can_create || flags.can_edit || flags.can_delete || flags.can_export;
                return (
                  <tr
                    key={item.key}
                    className={`transition-colors ${
                      item.key === 'events' && eventsEnabled
                        ? 'bg-gold/8'
                        : idx % 2 === 0
                        ? 'bg-transparent hover:bg-muted/15'
                        : 'bg-muted/5 hover:bg-muted/15'
                    }`}
                  >
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-foreground flex items-center gap-2">
                        <span className="text-[10px] font-mono text-muted-foreground w-4">{idx + 1}.</span>
                        <span>{item.label}</span>
                        {item.key === 'events' && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-gold/15 text-gold border border-gold/30 font-semibold">
                            Débloque les 8 modules
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-muted-foreground pl-6">{item.description}</div>
                    </td>
                    {ACTION_COLUMNS.map((col) => {
                      const checked = Boolean(flags[col.field]);
                      return (
                        <td key={col.key} className="py-2.5 px-2.5 text-center">
                          <label className="inline-flex items-center justify-center cursor-pointer p-1">
                            <input
                              type="checkbox"
                              checked={checked}
                              disabled={readOnly}
                              onChange={() => toggleGeneral(item.key, col.field)}
                              aria-label={`${item.label} - ${col.label}`}
                              className="w-4 h-4 accent-amber-500 rounded cursor-pointer disabled:cursor-not-allowed"
                            />
                          </label>
                        </td>
                      );
                    })}
                    {!readOnly && (
                      <td className="py-2.5 px-3 text-center">
                        <button
                          type="button"
                          onClick={() => toggleRowAll('general', item.key, hasAny)}
                          className="text-muted-foreground hover:text-gold transition-colors p-1"
                          title={hasAny ? 'Tout désactiver sur cette ligne' : 'Tout activer sur cette ligne'}
                        >
                          {hasAny ? <CheckSquare size={15} className="text-gold" /> : <Square size={15} />}
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 2. MATRICE DES 8 MODULES ÉVÉNEMENTIELS (CONDITIONNELLE AU DROIT ÉVÉNEMENTS) */}
      <div className="rounded-xl border border-gold/30 bg-card/60 overflow-hidden">
        <div className="px-4 py-3 border-b border-gold/20 bg-gold/5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Calendar size={16} className="text-gold" />
            <h3 className="text-sm font-semibold text-foreground">
              Permissions spécifiques aux Événements (8 modules MDIV Event Engine)
            </h3>
          </div>
          {eventsEnabled ? (
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
              Module Événements actif
            </span>
          ) : (
            <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-muted text-muted-foreground flex items-center gap-1">
              <Lock size={11} /> Activez « Événements » ci-dessus
            </span>
          )}
        </div>

        {!eventsEnabled ? (
          <div className="p-6 text-center text-xs text-muted-foreground">
            Cochez la permission générale <strong className="text-foreground">« 11. Événements (Consultation) »</strong> ci-dessus pour configurer l&apos;accès granulaire aux 8 modules événementiels (Catalogue, Champs &amp; Questions, Inscrits &amp; CRM, Pitchs, Rendez-vous B2B, Tombolas, Régie LIVE, Diffusion &amp; Liens).
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 z-10">
                <tr className="border-b border-gold/30 text-[11px] uppercase tracking-wider bg-[#121720]">
                  <th className="py-3 px-4 font-bold">
                    <span className="text-amber-300">Module Événementiel</span>
                  </th>
                  {ACTION_COLUMNS.map((col) => (
                    <th key={col.key} className="py-3 px-2 text-center font-bold w-24">
                      <span className="inline-flex flex-col items-center gap-1 text-slate-100">
                        <col.icon size={13} className="text-gold" />
                        <span>{col.label}</span>
                      </span>
                    </th>
                  ))}
                  {!readOnly && (
                    <th className="py-3 px-3 text-center font-bold w-16">
                      <span className="text-amber-300">Tout</span>
                    </th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40 text-xs">
                {EVENT_MODULES_CATALOG.map((mod, idx) => {
                  const flags = value.event_modules?.[mod.key] || EMPTY_PERMISSION_FLAGS;
                  const hasAny = flags.can_view || flags.can_create || flags.can_edit || flags.can_delete || flags.can_export;
                  return (
                    <tr key={mod.key} className="hover:bg-gold/5 transition-colors">
                      <td className="py-2.5 px-4">
                        <div className="font-semibold text-foreground flex items-center gap-2">
                          <span className="text-[10px] font-mono text-gold/70 w-4">{idx + 1}.</span>
                          <span>{mod.label}</span>
                        </div>
                        <div className="text-[11px] text-muted-foreground pl-6">{mod.description}</div>
                      </td>
                      {ACTION_COLUMNS.map((col) => {
                        const checked = Boolean(flags[col.field]);
                        return (
                          <td key={col.key} className="py-2.5 px-2.5 text-center">
                            <label className="inline-flex items-center justify-center cursor-pointer p-1">
                              <input
                                type="checkbox"
                                checked={checked}
                                disabled={readOnly}
                                onChange={() => toggleEventModule(mod.key, col.field)}
                                aria-label={`${mod.label} - ${col.label}`}
                                className="w-4 h-4 accent-amber-500 rounded cursor-pointer disabled:cursor-not-allowed"
                              />
                            </label>
                          </td>
                        );
                      })}
                      {!readOnly && (
                        <td className="py-2.5 px-3 text-center">
                          <button
                            type="button"
                            onClick={() => toggleRowAll('event_modules', mod.key, hasAny)}
                            className="text-muted-foreground hover:text-gold transition-colors p-1"
                            title={hasAny ? 'Tout désactiver' : 'Tout activer'}
                          >
                            {hasAny ? <CheckSquare size={15} className="text-gold" /> : <Square size={15} />}
                          </button>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
