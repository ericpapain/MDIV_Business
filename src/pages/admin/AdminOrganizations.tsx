// src/pages/admin/AdminOrganizations.tsx
// Rubrique Admin MDIV : Organisations & Comptes Business (CRUD, comptes, matrice RBAC, audit & événements)

import React, { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  Plus,
  Search,
  Shield,
  Users,
  Calendar,
  Mail,
  Phone,
  MapPin,
  Edit,
  PauseCircle,
  PlayCircle,
  KeyRound,
  Eye,
  X,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  UserPlus,
  RefreshCw,
  Crown,
  Copy,
  Check,
  ExternalLink,
} from 'lucide-react';
import { toast } from 'sonner';
import { ImageUpload } from '@/components/admin/ImageUpload';
import { PermissionsMatrixEditor } from '@/components/admin/organizations/PermissionsMatrixEditor';
import {
  createEmptyPermissionsMatrix,
  type Organization,
  type OrganizationPermissionsMatrix,
} from '@/types/organization';

const ROLE_LABELS: Record<string, string> = {
  ORG_ADMIN: 'Admin Organisation',
  ORG_MANAGER: 'Gestionnaire',
  ORG_VIEWER: 'Lecteur',
};

const ORG_TYPES = [
  'Entreprise',
  'Association',
  'Cabinet Conseil',
  'Club Affaires',
  'Institution',
  'Agence Événementielle',
  'Partenaire Stratégique',
  'Autre',
];

function generateStrongPassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$%';
  let out = 'Mdiv';
  for (let i = 0; i < 10; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function getAdminHeaders(): HeadersInit {
  const token = localStorage.getItem('mdiv_admin_token') || localStorage.getItem('mdiv_token');
  return {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  };
}

export default function AdminOrganizations() {
  const queryClient = useQueryClient();

  // Recherche, filtres & pagination
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [typeFilter, setTypeFilter] = useState('all');
  const [page, setPage] = useState(1);

  // Modale création / édition
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingOrg, setEditingOrg] = useState<Organization | null>(null);
  const [modalTab, setModalTab] = useState<'info' | 'account' | 'permissions'>('info');

  // Fiche détaillée
  const [detailOrg, setDetailOrg] = useState<Organization | null>(null);

  // Formulaire Organisation
  const [formOrg, setFormOrg] = useState({
    name: '',
    org_type: 'Entreprise',
    logo_url: '',
    description: '',
    address: '',
    country: 'France',
    phone: '',
    email: '',
    contact_name: '',
    extra_info: '',
    status: 'active' as 'active' | 'suspended',
  });

  // Formulaire Compte Business initial (ou ajout d'utilisateur)
  const [createInitialUser, setCreateInitialUser] = useState(true);
  const [formUser, setFormUser] = useState({
    first_name: '',
    last_name: '',
    email: '',
    password: '',
    role: 'ORG_ADMIN' as 'ORG_ADMIN' | 'ORG_MANAGER' | 'ORG_VIEWER',
    status: 'active' as 'active' | 'suspended',
  });

  // Matrice de permissions
  const [permissions, setPermissions] = useState<OrganizationPermissionsMatrix>(createEmptyPermissionsMatrix());

  // Ajout d'un nouvel utilisateur sur organisation existante
  const [newExtraUser, setNewExtraUser] = useState({
    first_name: '',
    last_name: '',
    email: '',
    password: '',
    role: 'ORG_MANAGER' as 'ORG_ADMIN' | 'ORG_MANAGER' | 'ORG_VIEWER',
  });

  // Réinitialisation manuelle / contrôlée du mot de passe d'un compte existant
  const [resettingUserId, setResettingUserId] = useState<number | null>(null);
  const [resetPasswordValue, setResetPasswordValue] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const copyText = (text: string, key: string, label = 'Copié dans le presse-papiers') => {
    if (!text) return;
    navigator.clipboard?.writeText(text).then(() => {
      setCopiedKey(key);
      toast.success(label);
      setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 1800);
    });
  };

  const { data: listResp, isLoading, refetch } = useQuery({
    queryKey: ['admin-organizations', search, statusFilter, typeFilter, page],
    queryFn: async () => {
      const qs = new URLSearchParams({
        action: 'list',
        page: String(page),
        limit: '12',
        status: statusFilter,
        org_type: typeFilter,
      });
      if (search.trim()) qs.set('search', search.trim());
      const res = await fetch(`/api/organizations.php?${qs.toString()}`, {
        headers: getAdminHeaders(),
        credentials: 'include',
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Erreur chargement organisations');
      return json;
    },
  });

  const organizations: Organization[] = listResp?.data || [];
  const pagination = listResp?.pagination || { total: 0, page: 1, total_pages: 1 };

  const { data: detailEvents } = useQuery({
    queryKey: ['admin-org-events', detailOrg?.id],
    queryFn: async () => {
      if (!detailOrg) return null;
      const res = await fetch(`/api/organizations.php?action=org_events&organization_id=${detailOrg.id}`, {
        headers: getAdminHeaders(),
        credentials: 'include',
      });
      const json = await res.json();
      return json.data || { upcoming: [], past: [] };
    },
    enabled: Boolean(detailOrg?.id),
  });

  const openCreateModal = () => {
    setEditingOrg(null);
    setFormOrg({
      name: '',
      org_type: 'Entreprise',
      logo_url: '',
      description: '',
      address: '',
      country: 'France',
      phone: '',
      email: '',
      contact_name: '',
      extra_info: '',
      status: 'active',
    });
    setCreateInitialUser(true);
    setFormUser({
      first_name: '',
      last_name: '',
      email: '',
      password: '',
      role: 'ORG_ADMIN',
      status: 'active',
    });
    setResettingUserId(null);
    setResetPasswordValue('');
    setPermissions(createEmptyPermissionsMatrix());
    setModalTab('info');
    setIsModalOpen(true);
  };

  const openEditModal = (org: Organization, initialTab: 'info' | 'account' | 'permissions' = 'info') => {
    setEditingOrg(org);
    setFormOrg({
      name: org.name || '',
      org_type: org.org_type || 'Entreprise',
      logo_url: org.logo_url || '',
      description: org.description || '',
      address: org.address || '',
      country: org.country || 'France',
      phone: org.phone || '',
      email: org.email || '',
      contact_name: org.contact_name || '',
      extra_info: org.extra_info || '',
      status: org.status || 'active',
    });
    setPermissions(org.permissions || createEmptyPermissionsMatrix());
    setNewExtraUser({
      first_name: '',
      last_name: '',
      email: '',
      password: '',
      role: 'ORG_MANAGER',
    });
    setResettingUserId(null);
    setResetPasswordValue('');
    setModalTab(initialTab);
    setIsModalOpen(true);
  };

  const saveOrgMutation = useMutation({
    mutationFn: async () => {
      if (!formOrg.name.trim() || !formOrg.email.trim()) {
        throw new Error("Le nom et l'email professionnel de l'organisation sont obligatoires.");
      }

      if (editingOrg) {
        const res = await fetch('/api/organizations.php?action=update', {
          method: 'POST',
          headers: getAdminHeaders(),
          credentials: 'include',
          body: JSON.stringify({
            id: editingOrg.id,
            ...formOrg,
            permissions,
          }),
        });
        const json = await res.json();
        if (!json.success) throw new Error(json.error || 'Erreur mise à jour');
        return json.data;
      } else {
        const payload: any = {
          ...formOrg,
          permissions,
        };
        if (createInitialUser) {
          if (!formUser.email.trim() || formUser.password.length < 8) {
            throw new Error('Veuillez renseigner un email valide et un mot de passe provisoire (8+ caractères) pour le compte Business.');
          }
          payload.initial_user = formUser;
        }
        const res = await fetch('/api/organizations.php?action=create', {
          method: 'POST',
          headers: getAdminHeaders(),
          credentials: 'include',
          body: JSON.stringify(payload),
        });
        const json = await res.json();
        if (!json.success) throw new Error(json.error || 'Erreur création');
        return json.data;
      }
    },
    onSuccess: (savedOrg) => {
      toast.success(editingOrg ? 'Organisation et permissions mises à jour !' : 'Organisation et compte Business créés avec succès !');
      queryClient.invalidateQueries({ queryKey: ['admin-organizations'] });
      if (detailOrg && detailOrg.id === savedOrg?.id) {
        setDetailOrg(savedOrg);
      }
      setIsModalOpen(false);
    },
    onError: (err: any) => {
      toast.error(err.message);
    },
  });

  const toggleOrgStatusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: 'active' | 'suspended' }) => {
      const res = await fetch('/api/organizations.php?action=toggle_status', {
        method: 'POST',
        headers: getAdminHeaders(),
        credentials: 'include',
        body: JSON.stringify({ id, status }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Erreur statut');
      return json.data;
    },
    onSuccess: (updated) => {
      toast.success(
        updated.status === 'suspended'
          ? 'Organisation suspendue. Ses événements et inscriptions sont intégralement conservés.'
          : 'Organisation réactivée avec succès.'
      );
      queryClient.invalidateQueries({ queryKey: ['admin-organizations'] });
      if (detailOrg?.id === updated.id) setDetailOrg(updated);
    },
    onError: (err: any) => toast.error(err.message),
  });

  const addUserMutation = useMutation({
    mutationFn: async () => {
      if (!editingOrg) throw new Error('Organisation requise');
      if (!newExtraUser.email.trim()) {
        throw new Error("L'adresse email professionnelle est obligatoire.");
      }
      if (newExtraUser.password.length < 8) {
        throw new Error('Le mot de passe provisoire doit contenir au moins 8 caractères.');
      }
      const res = await fetch('/api/organizations.php?action=create_user', {
        method: 'POST',
        headers: getAdminHeaders(),
        credentials: 'include',
        body: JSON.stringify({
          organization_id: editingOrg.id,
          ...newExtraUser,
          email: newExtraUser.email.trim().toLowerCase(),
        }),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Erreur création compte');
      return json.data;
    },
    onSuccess: (createdUser) => {
      toast.success(`Compte Business créé pour ${createdUser.email}`);
      queryClient.invalidateQueries({ queryKey: ['admin-organizations'] });
      if (editingOrg) {
        setEditingOrg({
          ...editingOrg,
          users: [...(editingOrg.users || []), createdUser],
        });
      }
      setNewExtraUser({
        first_name: '',
        last_name: '',
        email: '',
        password: '',
        role: 'ORG_MANAGER',
      });
    },
    onError: (err: any) => toast.error(err.message),
  });

  const updateUserMutation = useMutation({
    mutationFn: async (payload: { id: number; status?: 'active' | 'suspended'; new_password?: string }) => {
      if (payload.new_password !== undefined && payload.new_password.length < 8) {
        throw new Error('Le nouveau mot de passe doit contenir au moins 8 caractères.');
      }
      const res = await fetch('/api/organizations.php?action=update_user', {
        method: 'POST',
        headers: getAdminHeaders(),
        credentials: 'include',
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || 'Erreur mise à jour compte');
      return { user: json.data, wasPasswordReset: Boolean(payload.new_password) };
    },
    onSuccess: ({ user: updatedUser, wasPasswordReset }) => {
      toast.success(
        wasPasswordReset
          ? 'Mot de passe mis à jour avec succès. Le compte devra le changer à sa prochaine connexion.'
          : 'Compte Business mis à jour.'
      );
      if (wasPasswordReset) {
        setResettingUserId(null);
        setResetPasswordValue('');
      }
      queryClient.invalidateQueries({ queryKey: ['admin-organizations'] });
      if (editingOrg) {
        setEditingOrg({
          ...editingOrg,
          users: (editingOrg.users || []).map((u) => (u.id === updatedUser.id ? updatedUser : u)),
        });
      }
    },
    onError: (err: any) => toast.error(err.message),
  });

  const activeCount = organizations.filter((o) => o.status === 'active').length;
  const suspendedCount = organizations.filter((o) => o.status === 'suspended').length;
  const totalOrgEvents = organizations.reduce((acc, o) => acc + (o.events_count || 0), 0);

  return (
    <div className="space-y-6 pb-12">
      {/* En-tête */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/60 pb-5">
        <div>
          <div className="text-[11px] uppercase tracking-[0.22em] text-gold font-semibold flex items-center gap-2 mb-1">
            <Building2 size={13} /> Plateforme Multi-Organisations
          </div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-foreground">
            Organisations &amp; Comptes Business
          </h1>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Créez des espaces Business isolés, attribuez les permissions granulaires et supervisez l&apos;ensemble de l&apos;écosystème MDIV.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <a
            href="/business/login"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg border border-gold/40 text-gold hover:bg-gold/10 font-semibold text-xs uppercase tracking-wider transition-all"
          >
            Portail Business <ExternalLink size={14} />
          </a>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-gradient-to-r from-amber-500 to-yellow-500 hover:from-amber-400 hover:to-yellow-400 text-slate-950 font-bold text-xs uppercase tracking-wider shadow-lg shadow-amber-500/20 transition-all cursor-pointer"
          >
            <Plus size={16} /> Créer une organisation
          </button>
        </div>
      </div>

      {/* KPIs Synthèse */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-xl border border-border/70 bg-card/60">
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Total Organisations</div>
          <div className="text-2xl font-display font-bold gold-text mt-1">{pagination.total}</div>
        </div>
        <div className="p-4 rounded-xl border border-emerald-500/25 bg-emerald-500/5">
          <div className="text-[11px] uppercase tracking-wider text-emerald-400/80">Actives</div>
          <div className="text-2xl font-display font-bold text-emerald-400 mt-1">{activeCount}</div>
        </div>
        <div className="p-4 rounded-xl border border-amber-500/25 bg-amber-500/5">
          <div className="text-[11px] uppercase tracking-wider text-amber-400/80">Suspendues</div>
          <div className="text-2xl font-display font-bold text-amber-400 mt-1">{suspendedCount}</div>
        </div>
        <div className="p-4 rounded-xl border border-border/70 bg-card/60">
          <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Événements rattachés</div>
          <div className="text-2xl font-display font-bold text-foreground mt-1">{totalOrgEvents}</div>
        </div>
      </div>

      {/* Barre de recherche & filtres */}
      <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between p-3.5 rounded-xl border border-border/70 bg-card/40">
        <div className="relative flex-1 max-w-md">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Rechercher par nom, responsable, email, pays..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-background border border-border/80 focus:border-gold/60 outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as any);
              setPage(1);
            }}
            className="px-3 py-2 text-xs rounded-lg bg-background border border-border/80 outline-none"
          >
            <option value="all">Tous les statuts</option>
            <option value="active">Actives</option>
            <option value="suspended">Suspendues</option>
          </select>

          <select
            value={typeFilter}
            onChange={(e) => {
              setTypeFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs rounded-lg bg-background border border-border/80 outline-none"
          >
            <option value="all">Tous les types</option>
            {ORG_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => refetch()}
            className="p-2 rounded-lg border border-border/80 hover:border-gold/50 text-muted-foreground hover:text-gold transition-colors"
            title="Actualiser"
          >
            <RefreshCw size={14} />
          </button>
        </div>
      </div>

      {/* Tableau des Organisations */}
      <div className="rounded-xl border border-border/70 bg-card/50 overflow-hidden">
        {isLoading ? (
          <div className="py-16 flex items-center justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-gold" />
          </div>
        ) : organizations.length === 0 ? (
          <div className="py-16 text-center space-y-2">
            <Building2 className="w-10 h-10 text-muted-foreground/40 mx-auto" />
            <p className="text-sm font-medium text-foreground">Aucune organisation trouvée</p>
            <p className="text-xs text-muted-foreground">Créez votre première organisation Business ou modifiez vos filtres.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-border/60 bg-muted/20 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <th className="py-3 px-4">Organisation</th>
                  <th className="py-3 px-4">Responsable &amp; Coordonnées</th>
                  <th className="py-3 px-3 text-center">Événements</th>
                  <th className="py-3 px-3 text-center">Inscriptions</th>
                  <th className="py-3 px-3 text-center">Statut</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/40 text-xs">
                {organizations.map((org) => (
                  <tr key={org.id} className="hover:bg-muted/15 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg border border-gold/25 bg-black/50 flex items-center justify-center overflow-hidden shrink-0">
                          {org.logo_url ? (
                            <img src={org.logo_url} alt={org.name} className="w-full h-full object-cover" />
                          ) : (
                            <Building2 size={18} className="text-gold" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="font-semibold text-foreground flex items-center gap-1.5">
                            <span className="truncate">{org.name}</span>
                            {org.is_platform_owner && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-gold/15 text-gold border border-gold/30 text-[10px] font-bold">
                                <Crown size={10} /> Propriétaire
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-muted-foreground flex items-center gap-2 mt-0.5">
                            <span>{org.org_type}</span>
                            <span>·</span>
                            <span>{org.country}</span>
                          </div>
                        </div>
                      </div>
                    </td>

                    <td className="py-3.5 px-4">
                      <div className="font-medium text-foreground">{org.contact_name || '—'}</div>
                      <div className="text-[11px] text-muted-foreground flex items-center gap-1.5 mt-0.5">
                        <Mail size={11} className="text-gold/70" /> {org.email}
                      </div>
                      {org.phone && (
                        <div className="text-[11px] text-muted-foreground flex items-center gap-1.5">
                          <Phone size={11} className="text-gold/70" /> {org.phone}
                        </div>
                      )}
                    </td>

                    <td className="py-3.5 px-3 text-center">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-muted/40 font-semibold">
                        <Calendar size={11} className="text-gold" /> {org.events_count ?? 0}
                      </span>
                    </td>

                    <td className="py-3.5 px-3 text-center">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-muted/40 font-semibold">
                        <Users size={11} className="text-gold" /> {org.attendees_count ?? 0}
                      </span>
                    </td>

                    <td className="py-3.5 px-3 text-center">
                      {org.status === 'active' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                          <CheckCircle2 size={11} /> Actif
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-400 border border-amber-500/30">
                          <AlertTriangle size={11} /> Suspendu
                        </span>
                      )}
                    </td>

                    <td className="py-3.5 px-4 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setDetailOrg(org)}
                          className="p-1.5 rounded-md border border-border/70 hover:border-gold/60 text-muted-foreground hover:text-gold transition-colors"
                          title="Consulter la fiche détaillée"
                        >
                          <Eye size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(org, 'permissions')}
                          className="p-1.5 rounded-md border border-border/70 hover:border-gold/60 text-muted-foreground hover:text-gold transition-colors"
                          title="Permissions & Accès"
                        >
                          <Shield size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(org, 'info')}
                          className="p-1.5 rounded-md border border-border/70 hover:border-gold/60 text-muted-foreground hover:text-gold transition-colors"
                          title="Modifier l'organisation"
                        >
                          <Edit size={14} />
                        </button>
                        {!org.is_platform_owner && (
                          <button
                            type="button"
                            onClick={() =>
                              toggleOrgStatusMutation.mutate({
                                id: org.id,
                                status: org.status === 'active' ? 'suspended' : 'active',
                              })
                            }
                            className={`p-1.5 rounded-md border transition-colors ${
                              org.status === 'active'
                                ? 'border-amber-500/30 text-amber-400 hover:bg-amber-500/15'
                                : 'border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/15'
                            }`}
                            title={org.status === 'active' ? 'Suspendre' : 'Réactiver'}
                          >
                            {org.status === 'active' ? <PauseCircle size={14} /> : <PlayCircle size={14} />}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {pagination.total_pages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 border-t border-border/60 text-xs text-muted-foreground">
            <span>
              Page {pagination.page} / {pagination.total_pages} ({pagination.total} organisations)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="p-1.5 rounded border border-border disabled:opacity-40"
              >
                <ChevronLeft size={14} />
              </button>
              <button
                type="button"
                disabled={page >= pagination.total_pages}
                onClick={() => setPage((p) => p + 1)}
                className="p-1.5 rounded border border-border disabled:opacity-40"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* PANNEAU CONSULTATION DÉTAILLÉE */}
      {detailOrg && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#0c0f12] border border-gold/30 rounded-2xl max-w-4xl w-full max-h-[88vh] overflow-hidden flex flex-col shadow-2xl">
            <div className="px-6 py-4 border-b border-border/70 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-xl border border-gold/30 bg-black flex items-center justify-center overflow-hidden">
                  {detailOrg.logo_url ? (
                    <img src={detailOrg.logo_url} alt={detailOrg.name} className="w-full h-full object-cover" />
                  ) : (
                    <Building2 className="text-gold" size={20} />
                  )}
                </div>
                <div>
                  <h2 className="font-display text-lg font-bold text-foreground">{detailOrg.name}</h2>
                  <p className="text-xs text-muted-foreground">
                    {detailOrg.org_type} · {detailOrg.country} · Créée le {new Date(detailOrg.created_at).toLocaleDateString('fr-FR')}
                  </p>
                </div>
              </div>
              <button type="button" onClick={() => setDetailOrg(null)} className="p-2 text-muted-foreground hover:text-foreground">
                <X size={18} />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl bg-muted/15 border border-border/60 space-y-1.5 text-xs">
                  <div className="text-muted-foreground uppercase text-[10px] tracking-wider">Coordonnées</div>
                  <div className="font-medium text-foreground">{detailOrg.contact_name || '—'}</div>
                  <div className="flex items-center gap-1.5 text-muted-foreground"><Mail size={12} className="text-gold" /> {detailOrg.email}</div>
                  {detailOrg.phone && <div className="flex items-center gap-1.5 text-muted-foreground"><Phone size={12} className="text-gold" /> {detailOrg.phone}</div>}
                  {detailOrg.address && <div className="flex items-center gap-1.5 text-muted-foreground"><MapPin size={12} className="text-gold" /> {detailOrg.address}</div>}
                </div>
                <div className="p-4 rounded-xl bg-muted/15 border border-border/60">
                  <div className="text-muted-foreground uppercase text-[10px] tracking-wider">Événements</div>
                  <div className="text-3xl font-display font-bold gold-text mt-2">{detailOrg.events_count ?? 0}</div>
                  <div className="text-[11px] text-muted-foreground mt-1">Strictement isolés à cette organisation</div>
                </div>
                <div className="p-4 rounded-xl bg-muted/15 border border-border/60">
                  <div className="text-muted-foreground uppercase text-[10px] tracking-wider">Inscriptions valides</div>
                  <div className="text-3xl font-display font-bold text-emerald-400 mt-2">{detailOrg.attendees_count ?? 0}</div>
                  <div className="text-[11px] text-muted-foreground mt-1">{detailOrg.users_count ?? 0} compte(s) Business associé(s)</div>
                </div>
              </div>

              {detailOrg.description && (
                <div className="p-4 rounded-xl bg-muted/10 border border-border/50 text-xs text-muted-foreground">
                  {detailOrg.description}
                </div>
              )}

              {/* Comptes utilisateurs */}
              <div>
                <h3 className="text-sm font-semibold mb-2.5 flex items-center gap-2">
                  <Users size={15} className="text-gold" /> Comptes Business associés ({detailOrg.users?.length || 0})
                </h3>
                {!detailOrg.users || detailOrg.users.length === 0 ? (
                  <p className="text-xs text-muted-foreground italic">Aucun compte Business créé pour cette organisation.</p>
                ) : (
                  <div className="grid sm:grid-cols-2 gap-2.5">
                    {detailOrg.users.map((u) => (
                      <div key={u.id} className="p-3 rounded-lg border border-border/60 bg-muted/10 flex items-center justify-between text-xs">
                        <div>
                          <div className="font-semibold text-foreground">{u.first_name} {u.last_name}</div>
                          <div className="text-muted-foreground">{u.email}</div>
                        </div>
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${u.status === 'active' ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-400'}`}>
                          {u.status === 'active' ? 'Actif' : 'Suspendu'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Événements de l'organisation */}
              <div>
                <h3 className="text-sm font-semibold mb-2.5 flex items-center gap-2">
                  <Calendar size={15} className="text-gold" /> Événements de l&apos;organisation
                </h3>
                {(() => {
                  const allEvs = [...(detailEvents?.upcoming || []), ...(detailEvents?.past || [])];
                  if (allEvs.length === 0) {
                    return <p className="text-xs text-muted-foreground italic">Aucun événement rattaché à cette organisation.</p>;
                  }
                  return (
                    <div className="space-y-2">
                      {allEvs.map((ev: any) => (
                        <div key={ev.id} className="p-3 rounded-lg border border-border/60 bg-muted/10 flex items-center justify-between text-xs">
                          <div>
                            <div className="font-semibold text-foreground">{ev.title}</div>
                            <div className="text-[11px] text-muted-foreground">
                              {new Date(ev.date).toLocaleDateString('fr-FR')} · {ev.location} · {ev.attendees_count ?? 0} inscrit(s)
                            </div>
                          </div>
                          <span className="px-2 py-0.5 rounded bg-gold/15 text-gold text-[10px] font-semibold uppercase">
                            {ev.publication_status || 'published'}
                          </span>
                        </div>
                      ))}
                    </div>
                  );
                })()}
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-border/70 flex justify-end gap-2 bg-muted/10">
              <button
                type="button"
                onClick={() => {
                  const target = detailOrg;
                  setDetailOrg(null);
                  openEditModal(target, 'permissions');
                }}
                className="px-4 py-2 rounded-lg border border-gold/40 text-gold text-xs font-semibold hover:bg-gold/10"
              >
                Gérer les permissions
              </button>
              <button
                type="button"
                onClick={() => setDetailOrg(null)}
                className="px-4 py-2 rounded-lg bg-muted text-foreground text-xs font-semibold"
              >
                Fermer
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODALE CRÉATION / ÉDITION ORGANISATION + COMPTE BUSINESS + PERMISSIONS */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
          <div className="bg-[#0c0f12] border border-gold/30 rounded-2xl max-w-5xl w-full max-h-[92vh] overflow-hidden flex flex-col shadow-2xl">
            {/* Header Modale */}
            <div className="px-6 py-4 border-b border-border/70 flex items-center justify-between bg-muted/10">
              <div>
                <h2 className="font-display text-lg font-bold text-foreground">
                  {editingOrg ? `Modifier : ${editingOrg.name}` : 'Créer une nouvelle organisation Business'}
                </h2>
                <p className="text-xs text-muted-foreground">
                  Configurez l&apos;identité, le(s) compte(s) d&apos;accès et la matrice granulaire des permissions.
                </p>
              </div>
              <button type="button" onClick={() => setIsModalOpen(false)} className="p-2 text-muted-foreground hover:text-foreground">
                <X size={18} />
              </button>
            </div>

            {/* Onglets */}
            <div className="flex border-b border-border/70 px-6 bg-muted/5 overflow-x-auto">
              {[
                { id: 'info', label: '1. Organisation', icon: Building2 },
                { id: 'account', label: editingOrg ? '2. Comptes Business' : '2. Compte Business initial', icon: KeyRound },
                { id: 'permissions', label: '3. Permissions & Accès', icon: Shield },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setModalTab(t.id as any)}
                  className={`flex items-center gap-2 px-4 py-3 text-xs font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                    modalTab === t.id
                      ? 'border-gold text-gold'
                      : 'border-transparent text-muted-foreground hover:text-foreground'
                  }`}
                >
                  <t.icon size={14} /> {t.label}
                </button>
              ))}
            </div>

            {/* Corps Modale */}
            <div className="p-6 overflow-y-auto flex-1 space-y-5">
              {modalTab === 'info' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div>
                    <label className="block font-semibold mb-1.5 text-foreground">Nom de l&apos;organisation *</label>
                    <input
                      type="text"
                      value={formOrg.name}
                      onChange={(e) => setFormOrg({ ...formOrg, name: e.target.value })}
                      placeholder="Ex : Cabinet Horizon Capital"
                      className="w-full px-3 py-2 rounded-lg bg-background border border-border/80 focus:border-gold/60 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1.5 text-foreground">Type d&apos;organisation</label>
                    <select
                      value={formOrg.org_type}
                      onChange={(e) => setFormOrg({ ...formOrg, org_type: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg bg-background border border-border/80 outline-none"
                    >
                      {ORG_TYPES.map((t) => (
                        <option key={t} value={t}>{t}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold mb-1.5 text-foreground">Nom du responsable</label>
                    <input
                      type="text"
                      value={formOrg.contact_name}
                      onChange={(e) => setFormOrg({ ...formOrg, contact_name: e.target.value })}
                      placeholder="Prénom Nom"
                      className="w-full px-3 py-2 rounded-lg bg-background border border-border/80 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1.5 text-foreground">Adresse électronique professionnelle *</label>
                    <input
                      type="email"
                      value={formOrg.email}
                      onChange={(e) => setFormOrg({ ...formOrg, email: e.target.value })}
                      placeholder="direction@organisation.com"
                      className="w-full px-3 py-2 rounded-lg bg-background border border-border/80 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1.5 text-foreground">Téléphone</label>
                    <input
                      type="text"
                      value={formOrg.phone}
                      onChange={(e) => setFormOrg({ ...formOrg, phone: e.target.value })}
                      placeholder="+33 6 00 00 00 00"
                      className="w-full px-3 py-2 rounded-lg bg-background border border-border/80 outline-none"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold mb-1.5 text-foreground">Pays</label>
                    <input
                      type="text"
                      value={formOrg.country}
                      onChange={(e) => setFormOrg({ ...formOrg, country: e.target.value })}
                      placeholder="France"
                      className="w-full px-3 py-2 rounded-lg bg-background border border-border/80 outline-none"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block font-semibold mb-1.5 text-foreground">Adresse postale</label>
                    <input
                      type="text"
                      value={formOrg.address}
                      onChange={(e) => setFormOrg({ ...formOrg, address: e.target.value })}
                      placeholder="Adresse complète"
                      className="w-full px-3 py-2 rounded-lg bg-background border border-border/80 outline-none"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block font-semibold mb-1.5 text-foreground">Logo facultatif</label>
                    <ImageUpload value={formOrg.logo_url} onChange={(url) => setFormOrg({ ...formOrg, logo_url: url })} />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block font-semibold mb-1.5 text-foreground">Description</label>
                    <textarea
                      rows={3}
                      value={formOrg.description}
                      onChange={(e) => setFormOrg({ ...formOrg, description: e.target.value })}
                      placeholder="Activité, positionnement et partenariat..."
                      className="w-full px-3 py-2 rounded-lg bg-background border border-border/80 outline-none"
                    />
                  </div>
                  <div className="md:col-span-2">
                    <label className="block font-semibold mb-1.5 text-foreground">Informations complémentaires (interne MDIV)</label>
                    <textarea
                      rows={2}
                      value={formOrg.extra_info}
                      onChange={(e) => setFormOrg({ ...formOrg, extra_info: e.target.value })}
                      placeholder="Notes administratives, contrat, conditions..."
                      className="w-full px-3 py-2 rounded-lg bg-background border border-border/80 outline-none"
                    />
                  </div>
                </div>
              )}

              {modalTab === 'account' && !editingOrg && (
                <div className="space-y-4 text-xs">
                  <label className="flex items-center gap-2.5 p-3.5 rounded-xl border border-gold/25 bg-gold/5 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={createInitialUser}
                      onChange={(e) => setCreateInitialUser(e.target.checked)}
                      className="w-4 h-4 accent-amber-500"
                    />
                    <div>
                      <div className="font-semibold text-foreground">Créer le compte Business principal immédiatement</div>
                      <div className="text-[11px] text-muted-foreground">
                        Saisissez le mot de passe provisoire de votre choix (ou cliquez sur Générer). Il sera hashé en base et l&apos;utilisateur pourra se connecter sur <code className="text-gold">/business/login</code>.
                      </div>
                    </div>
                  </label>

                  {createInitialUser && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className="block font-semibold mb-1.5">Prénom *</label>
                        <input
                          type="text"
                          name="org_initial_first_name"
                          autoComplete="off"
                          value={formUser.first_name}
                          onChange={(e) => setFormUser({ ...formUser, first_name: e.target.value })}
                          placeholder="Ex : Jerry"
                          className="w-full px-3 py-2 rounded-lg bg-background border border-border/80 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold mb-1.5">Nom *</label>
                        <input
                          type="text"
                          name="org_initial_last_name"
                          autoComplete="off"
                          value={formUser.last_name}
                          onChange={(e) => setFormUser({ ...formUser, last_name: e.target.value })}
                          placeholder="Ex : Ngong"
                          className="w-full px-3 py-2 rounded-lg bg-background border border-border/80 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold mb-1.5">Identifiant / Email de connexion *</label>
                        <input
                          type="email"
                          name="org_initial_email"
                          autoComplete="off"
                          value={formUser.email}
                          onChange={(e) => setFormUser({ ...formUser, email: e.target.value })}
                          placeholder="responsable@organisation.com"
                          className="w-full px-3 py-2 rounded-lg bg-background border border-border/80 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block font-semibold mb-1.5">Mot de passe provisoire (8+ caractères) *</label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            name="org_initial_temp_password"
                            autoComplete="new-password"
                            value={formUser.password}
                            onChange={(e) => setFormUser({ ...formUser, password: e.target.value })}
                            placeholder="Saisissez un mot de passe (min. 8 car.)"
                            className="flex-1 px-3 py-2 rounded-lg bg-background border border-border/80 font-mono outline-none"
                          />
                          {formUser.password && (
                            <button
                              type="button"
                              onClick={() => copyText(formUser.password, 'init-pwd', 'Mot de passe copié')}
                              title="Copier le mot de passe"
                              className="px-2.5 py-2 rounded-lg border border-border text-foreground hover:border-gold/50 transition-colors"
                            >
                              {copiedKey === 'init-pwd' ? <Check size={14} className="text-emerald-400" /> : <Copy size={14} />}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setFormUser({ ...formUser, password: generateStrongPassword() })}
                            className="px-3 py-2 rounded-lg border border-gold/40 text-gold hover:bg-gold/10 font-semibold whitespace-nowrap"
                          >
                            Générer
                          </button>
                        </div>
                      </div>
                      <div>
                        <label className="block font-semibold mb-1.5">Statut du compte</label>
                        <select
                          value={formUser.status}
                          onChange={(e) => setFormUser({ ...formUser, status: e.target.value as any })}
                          className="w-full px-3 py-2 rounded-lg bg-background border border-border/80 outline-none"
                        >
                          <option value="active">Actif</option>
                          <option value="suspended">Suspendu</option>
                        </select>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {modalTab === 'account' && editingOrg && (
                <div className="space-y-6 text-xs">
                  {/* Bandeau lien portail Business */}
                  <div className="p-3.5 rounded-xl border border-gold/25 bg-gold/5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div>
                      <div className="font-semibold text-foreground">Portail de connexion Business</div>
                      <div className="text-[11px] text-muted-foreground">
                        Les utilisateurs de cette organisation se connectent sur{' '}
                        <code className="text-gold font-mono">{window.location.origin}/business/login</code>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => copyText(`${window.location.origin}/business/login`, 'portal-url', 'Lien /business/login copié')}
                        className="px-2.5 py-1.5 rounded-lg border border-gold/30 text-gold hover:bg-gold/10 font-semibold inline-flex items-center gap-1.5"
                      >
                        {copiedKey === 'portal-url' ? <Check size={12} /> : <Copy size={12} />} Copier le lien
                      </button>
                      <a
                        href="/business/login"
                        target="_blank"
                        rel="noreferrer"
                        className="px-2.5 py-1.5 rounded-lg bg-gold/15 border border-gold/40 text-gold hover:bg-gold/25 font-semibold inline-flex items-center gap-1.5"
                      >
                        Ouvrir <ExternalLink size={12} />
                      </a>
                    </div>
                  </div>

                  <div>
                    <h3 className="text-sm font-semibold mb-3">Comptes Business existants ({editingOrg.users?.length || 0})</h3>
                    {!editingOrg.users || editingOrg.users.length === 0 ? (
                      <p className="text-muted-foreground italic">Aucun compte utilisateur pour cette organisation.</p>
                    ) : (
                      <div className="space-y-2.5">
                        {editingOrg.users.map((u) => {
                          const isResetting = resettingUserId === u.id;
                          return (
                            <div key={u.id} className="p-3.5 rounded-xl border border-border/70 bg-muted/10 space-y-3">
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div className="min-w-0 space-y-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-semibold text-foreground text-sm">
                                      {u.first_name} {u.last_name}
                                    </span>
                                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-gold/15 text-gold border border-gold/25">
                                      {ROLE_LABELS[u.role] || u.role}
                                    </span>
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                        u.status === 'active'
                                          ? 'bg-emerald-500/15 text-emerald-400'
                                          : 'bg-amber-500/15 text-amber-400'
                                      }`}
                                    >
                                      {u.status === 'active' ? 'Actif' : 'Suspendu'}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5 text-muted-foreground">
                                    <Mail size={12} className="text-gold/70 shrink-0" />
                                    <span className="font-mono text-xs text-slate-200 select-all">{u.email}</span>
                                    <button
                                      type="button"
                                      onClick={() => copyText(u.email, `email-${u.id}`, `Email ${u.email} copié`)}
                                      title="Copier l'adresse email"
                                      className="p-1 rounded hover:bg-white/10 text-slate-400 hover:text-gold transition-colors"
                                    >
                                      {copiedKey === `email-${u.id}` ? (
                                        <Check size={12} className="text-emerald-400" />
                                      ) : (
                                        <Copy size={12} />
                                      )}
                                    </button>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (isResetting) {
                                        setResettingUserId(null);
                                        setResetPasswordValue('');
                                      } else {
                                        setResettingUserId(u.id);
                                        setResetPasswordValue('');
                                      }
                                    }}
                                    className={`px-2.5 py-1.5 rounded-lg border text-foreground flex items-center gap-1 transition-colors ${
                                      isResetting
                                        ? 'border-gold bg-gold/15 text-gold'
                                        : 'border-border hover:border-gold/50'
                                    }`}
                                  >
                                    <KeyRound size={12} className="text-gold" /> Modifier MDP
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      updateUserMutation.mutate({
                                        id: u.id,
                                        status: u.status === 'active' ? 'suspended' : 'active',
                                      })
                                    }
                                    className={`px-2.5 py-1.5 rounded-lg font-semibold ${
                                      u.status === 'active'
                                        ? 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                                        : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                                    }`}
                                  >
                                    {u.status === 'active' ? 'Suspendre' : 'Réactiver'}
                                  </button>
                                </div>
                              </div>

                              {/* Panneau inline pour définir un nouveau mot de passe au choix */}
                              {isResetting && (
                                <div className="pt-3 border-t border-border/60 flex flex-col sm:flex-row items-stretch sm:items-end gap-2">
                                  <div className="flex-1">
                                    <label className="block text-[11px] font-semibold text-gold mb-1">
                                      Nouveau mot de passe provisoire pour {u.email} (min. 8 caractères)
                                    </label>
                                    <div className="flex gap-2">
                                      <input
                                        type="text"
                                        name={`reset_pwd_${u.id}`}
                                        autoComplete="new-password"
                                        value={resetPasswordValue}
                                        onChange={(e) => setResetPasswordValue(e.target.value)}
                                        placeholder="Saisissez le nouveau mot de passe..."
                                        className="flex-1 px-3 py-1.5 rounded-lg bg-background border border-border/80 font-mono outline-none"
                                      />
                                      {resetPasswordValue && (
                                        <button
                                          type="button"
                                          onClick={() => copyText(resetPasswordValue, `reset-${u.id}`, 'Mot de passe copié')}
                                          title="Copier le mot de passe"
                                          className="px-2.5 py-1.5 rounded-lg border border-border text-foreground hover:border-gold/50"
                                        >
                                          {copiedKey === `reset-${u.id}` ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                                        </button>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => setResetPasswordValue(generateStrongPassword())}
                                        className="px-2.5 py-1.5 rounded-lg border border-gold/40 text-gold hover:bg-gold/10 font-semibold whitespace-nowrap"
                                      >
                                        Générer
                                      </button>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      disabled={updateUserMutation.isPending || resetPasswordValue.length < 8}
                                      onClick={() =>
                                        updateUserMutation.mutate({
                                          id: u.id,
                                          new_password: resetPasswordValue,
                                        })
                                      }
                                      className="px-3.5 py-1.5 rounded-lg bg-gold text-slate-950 font-bold hover:bg-gold-light disabled:opacity-50"
                                    >
                                      {updateUserMutation.isPending ? 'Enregistrement...' : 'Valider MDP'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setResettingUserId(null);
                                        setResetPasswordValue('');
                                      }}
                                      className="px-2.5 py-1.5 rounded-lg border border-border text-muted-foreground hover:text-foreground"
                                    >
                                      Annuler
                                    </button>
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Ajout multi-utilisateurs */}
                  <div className="p-4 rounded-xl border border-gold/25 bg-gold/5 space-y-3">
                    <h4 className="font-semibold text-foreground flex items-center gap-2">
                      <UserPlus size={14} className="text-gold" /> Ajouter un compte Business supplémentaire
                    </h4>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold mb-1 text-foreground">Prénom</label>
                        <input
                          type="text"
                          name="extra_user_first_name"
                          autoComplete="off"
                          placeholder="Prénom"
                          value={newExtraUser.first_name}
                          onChange={(e) => setNewExtraUser({ ...newExtraUser, first_name: e.target.value })}
                          className="w-full px-3 py-2 rounded-lg bg-background border border-border/80 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold mb-1 text-foreground">Nom</label>
                        <input
                          type="text"
                          name="extra_user_last_name"
                          autoComplete="off"
                          placeholder="Nom"
                          value={newExtraUser.last_name}
                          onChange={(e) => setNewExtraUser({ ...newExtraUser, last_name: e.target.value })}
                          className="w-full px-3 py-2 rounded-lg bg-background border border-border/80 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold mb-1 text-foreground">Email professionnel *</label>
                        <input
                          type="email"
                          name="extra_user_email"
                          autoComplete="off"
                          placeholder="prenom.nom@organisation.com"
                          value={newExtraUser.email}
                          onChange={(e) => setNewExtraUser({ ...newExtraUser, email: e.target.value })}
                          className="w-full px-3 py-2 rounded-lg bg-background border border-border/80 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold mb-1 text-foreground">Mot de passe provisoire (8+ car.) *</label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            name="extra_user_temp_password"
                            autoComplete="new-password"
                            placeholder="Saisissez un mot de passe..."
                            value={newExtraUser.password}
                            onChange={(e) => setNewExtraUser({ ...newExtraUser, password: e.target.value })}
                            className="flex-1 px-3 py-2 rounded-lg bg-background border border-border/80 font-mono outline-none"
                          />
                          {newExtraUser.password && (
                            <button
                              type="button"
                              onClick={() => copyText(newExtraUser.password, 'extra-pwd', 'Mot de passe copié')}
                              title="Copier le mot de passe"
                              className="px-2.5 py-2 rounded-lg border border-border text-foreground hover:border-gold/50"
                            >
                              {copiedKey === 'extra-pwd' ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setNewExtraUser({ ...newExtraUser, password: generateStrongPassword() })}
                            className="px-2.5 py-2 rounded-lg border border-gold/40 text-gold hover:bg-gold/10 font-semibold whitespace-nowrap"
                          >
                            Générer
                          </button>
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={addUserMutation.isPending}
                      onClick={() => addUserMutation.mutate()}
                      className="px-4 py-2 rounded-lg bg-gold text-slate-950 font-bold text-xs hover:bg-gold-light transition-colors"
                    >
                      {addUserMutation.isPending ? 'Création...' : 'Ajouter ce compte Business'}
                    </button>
                  </div>
                </div>
              )}

              {modalTab === 'permissions' && (
                <PermissionsMatrixEditor
                  value={permissions}
                  onChange={setPermissions}
                  readOnly={Boolean(editingOrg?.is_platform_owner)}
                />
              )}
            </div>

            {/* Footer Modale */}
            <div className="px-6 py-4 border-t border-border/70 bg-muted/10 flex items-center justify-between gap-3">
              <div className="text-[11px] text-muted-foreground">
                Les permissions modifiées s&apos;appliquent immédiatement côté serveur.
              </div>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-border text-xs font-semibold hover:bg-muted/30"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  disabled={saveOrgMutation.isPending}
                  onClick={() => saveOrgMutation.mutate()}
                  className="px-5 py-2 rounded-lg bg-gradient-to-r from-amber-500 to-yellow-500 text-slate-950 font-bold text-xs uppercase tracking-wider flex items-center gap-2 cursor-pointer"
                >
                  {saveOrgMutation.isPending && <Loader2 size={14} className="animate-spin" />}
                  {editingOrg ? 'Enregistrer les modifications' : "Créer l'organisation"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
