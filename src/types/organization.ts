// src/types/organization.ts
// Types canoniques partagés (Frontend & Backend) pour l'architecture Multi-Organisations, RBAC et Hero CMS

export type GeneralPermissionKey =
  | 'overview'
  | 'blog'
  | 'hero_news'
  | 'ai_settings'
  | 'performance'
  | 'applications'
  | 'members'
  | 'partners'
  | 'ambassadors'
  | 'videos'
  | 'events'
  | 'cafe_rencontre'
  | 'cafe_rencontre_requests'
  | 'sejours'
  | 'reviews'
  | 'replays'
  | 'pricing';

export type EventModulePermissionKey =
  | 'catalog'
  | 'custom_fields'
  | 'attendees_crm'
  | 'pitches'
  | 'b2b_meetings'
  | 'tombola'
  | 'live_regie'
  | 'distribution_links';

export type PermissionAction = 'view' | 'create' | 'edit' | 'delete' | 'export';

export interface PermissionFlags {
  can_view: boolean;
  can_create: boolean;
  can_edit: boolean;
  can_delete: boolean;
  can_export: boolean;
}

export interface GeneralPermissionDefinition {
  key: GeneralPermissionKey;
  label: string;
  description: string;
  adminRoute: string;
  supportsExport?: boolean;
}

export interface EventModulePermissionDefinition {
  key: EventModulePermissionKey;
  tabKey: 'features' | 'fields' | 'attendees' | 'pitches' | 'meetings' | 'tombola' | 'regie' | 'links';
  label: string;
  description: string;
  supportsExport?: boolean;
}

export const GENERAL_PERMISSIONS_CATALOG: GeneralPermissionDefinition[] = [
  { key: 'overview', label: "Vue d'ensemble", description: "Accès aux statistiques globales et synthèse", adminRoute: "/admin" },
  { key: 'blog', label: "Blog & Actualités", description: "Consultation et rédaction des articles", adminRoute: "/admin/blog" },
  { key: 'hero_news', label: "Actualités Hero", description: "Consultation des actualités de la bannière", adminRoute: "/admin/actualites" },
  { key: 'ai_settings', label: "Modèles & Fournisseurs IA", description: "Configuration des moteurs IA", adminRoute: "/admin/ai-settings" },
  { key: 'performance', label: "Pilotage & Performance", description: "Suivi KPIs, pipeline et revues", adminRoute: "/admin/performance", supportsExport: true },
  { key: 'applications', label: "Candidatures", description: "Suivi des demandes entrantes", adminRoute: "/admin/demandes", supportsExport: true },
  { key: 'members', label: "Membres", description: "Répertoire des membres", adminRoute: "/admin/members", supportsExport: true },
  { key: 'partners', label: "Partenaires", description: "Gestion des partenaires", adminRoute: "/admin/partners" },
  { key: 'ambassadors', label: "Ambassadeurs", description: "Réseau d'ambassadeurs", adminRoute: "/admin/ambassadors" },
  { key: 'videos', label: "Vidéos", description: "Bibliothèque de vidéos", adminRoute: "/admin/videos" },
  { key: 'events', label: "Événements", description: "Gestion des événements de l'organisation", adminRoute: "/admin/events", supportsExport: true },
  { key: 'cafe_rencontre', label: "Café Rencontre", description: "Campagnes QR Café Rencontre", adminRoute: "/admin/cafe-rencontre" },
  { key: 'cafe_rencontre_requests', label: "Demandes RDV Café", description: "Suivi des demandes de rendez-vous Café", adminRoute: "/admin/cafe-rencontre/demandes", supportsExport: true },
  { key: 'sejours', label: "Séjours", description: "Gestion des séjours immersifs", adminRoute: "/admin/sejours" },
  { key: 'reviews', label: "Avis & Témoignages", description: "Modération et affichage des avis", adminRoute: "/admin/reviews" },
  { key: 'replays', label: "Replays", description: "Galeries photos et vidéos post-événement", adminRoute: "/admin/replays" },
  { key: 'pricing', label: "Tarification", description: "Grilles tarifaires et formules", adminRoute: "/admin/tarification" },
];

export const EVENT_MODULES_CATALOG: EventModulePermissionDefinition[] = [
  { key: 'catalog', tabKey: 'features', label: "Catalogue", description: "Activation et paramétrage des modules événementiels" },
  { key: 'custom_fields', tabKey: 'fields', label: "Champs & Questions", description: "Constructeur de questions sur-mesure du formulaire d'inscription" },
  { key: 'attendees_crm', tabKey: 'attendees', label: "Inscrits & CRM", description: "Liste des participants, émargement et exports CSV", supportsExport: true },
  { key: 'pitches', tabKey: 'pitches', label: "Pitchs Entreprises", description: "Modération et ordre de passage des pitchs", supportsExport: true },
  { key: 'b2b_meetings', tabKey: 'meetings', label: "Rendez-vous B2B", description: "Créneaux 1-to-1 et réservations partenaires", supportsExport: true },
  { key: 'tombola', tabKey: 'tombola', label: "Tombolas", description: "Lots, tirages cryptographiques et exports", supportsExport: true },
  { key: 'live_regie', tabKey: 'regie', label: "Régie LIVE (1080p)", description: "Pilotage de l'écran géant en direct" },
  { key: 'distribution_links', tabKey: 'links', label: "Diffusion & Liens", description: "Liens publics d'inscription, QR codes et intégrations" },
];

export const EMPTY_PERMISSION_FLAGS: PermissionFlags = {
  can_view: false,
  can_create: false,
  can_edit: false,
  can_delete: false,
  can_export: false,
};

export type OrganizationPermissionsMatrix = {
  general: Record<GeneralPermissionKey, PermissionFlags>;
  event_modules: Record<EventModulePermissionKey, PermissionFlags>;
};

export function createEmptyPermissionsMatrix(): OrganizationPermissionsMatrix {
  const general = {} as Record<GeneralPermissionKey, PermissionFlags>;
  for (const item of GENERAL_PERMISSIONS_CATALOG) {
    general[item.key] = { ...EMPTY_PERMISSION_FLAGS };
  }
  const event_modules = {} as Record<EventModulePermissionKey, PermissionFlags>;
  for (const mod of EVENT_MODULES_CATALOG) {
    event_modules[mod.key] = { ...EMPTY_PERMISSION_FLAGS };
  }
  return { general, event_modules };
}

export type OrganizationStatus = 'active' | 'suspended';
export type PublicationStatus = 'draft' | 'pending_review' | 'published' | 'archived';

export interface Organization {
  id: number;
  slug: string;
  name: string;
  org_type: string;
  logo_url?: string | null;
  description?: string | null;
  address?: string | null;
  country: string;
  phone?: string | null;
  email: string;
  contact_name: string;
  extra_info?: string | null;
  is_platform_owner: boolean;
  status: OrganizationStatus;
  created_at: string;
  updated_at?: string | null;
  // Agrégats calculés côté serveur
  events_count?: number;
  attendees_count?: number;
  users_count?: number;
  users?: OrganizationUserPublic[];
  permissions?: OrganizationPermissionsMatrix;
}

export interface OrganizationUserPublic {
  id: number;
  organization_id: number;
  first_name: string;
  last_name: string;
  email: string;
  phone?: string | null;
  role: 'ORG_ADMIN' | 'ORG_MANAGER' | 'ORG_VIEWER';
  must_change_password: boolean;
  status: OrganizationStatus;
  last_login_at?: string | null;
  created_at: string;
}

export interface BusinessSessionPayload {
  token: string;
  user: OrganizationUserPublic;
  organization: Organization;
  permissions: OrganizationPermissionsMatrix;
}

export type HeroTransitionType =
  | 'crossfade'
  | 'zoom_in'
  | 'zoom_out'
  | 'slide_horizontal'
  | 'perspective';

export interface HeroMediaSlide {
  id: number;
  event_id?: number | null;
  source_type: 'event' | 'sejour' | 'replay_gallery' | 'custom';
  source_label?: string | null;
  media_type: 'image' | 'video';
  media_url: string;
  poster_url?: string | null;
  alt_text?: string | null;
  caption?: string | null;
  sort_order: number;
  duration_ms: number;
  transition_type: HeroTransitionType;
  is_active: boolean;
  status: 'published' | 'draft';
  created_at?: string;
  updated_at?: string | null;
}

export interface SecurityAuditLog {
  id: number;
  actor_type: 'mdiv_admin' | 'business_user' | 'system';
  actor_id?: number | null;
  actor_email?: string | null;
  organization_id?: number | null;
  action: string;
  resource_type: string;
  resource_id?: string | null;
  details_json?: string | null;
  ip_address?: string | null;
  created_at: string;
}
