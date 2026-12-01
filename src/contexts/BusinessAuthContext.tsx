// src/contexts/BusinessAuthContext.tsx
// Contexte dédié à l'Espace Business d'organisation (séparé de MDIV Admin et du SaaS Services IA)

import React, { createContext, useContext, useState, useEffect, useCallback, ReactNode } from 'react';
import {
  createEmptyPermissionsMatrix,
  type Organization,
  type OrganizationUserPublic,
  type OrganizationPermissionsMatrix,
  type GeneralPermissionKey,
  type EventModulePermissionKey,
  type PermissionAction,
} from '@/types/organization';

interface BusinessAuthContextType {
  token: string | null;
  user: OrganizationUserPublic | null;
  organization: Organization | null;
  permissions: OrganizationPermissionsMatrix;
  isAuthenticated: boolean;
  isLoading: boolean;
  suspendedReason: string | null;
  login: (payload: {
    token: string;
    user: OrganizationUserPublic;
    organization: Organization;
    permissions: OrganizationPermissionsMatrix;
  }) => void;
  logout: () => Promise<void>;
  refreshSession: () => Promise<void>;
  hasGeneralPermission: (key: GeneralPermissionKey, action?: PermissionAction) => boolean;
  hasEventModulePermission: (key: EventModulePermissionKey, action?: PermissionAction) => boolean;
  getAuthHeaders: () => HeadersInit;
}

const BusinessAuthContext = createContext<BusinessAuthContextType | undefined>(undefined);

const TOKEN_KEY = 'mdiv_business_token';

export function BusinessAuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => localStorage.getItem(TOKEN_KEY));
  const [user, setUser] = useState<OrganizationUserPublic | null>(null);
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [permissions, setPermissions] = useState<OrganizationPermissionsMatrix>(createEmptyPermissionsMatrix());
  const [isLoading, setIsLoading] = useState(true);
  const [suspendedReason, setSuspendedReason] = useState<string | null>(null);

  const getAuthHeaders = useCallback((): HeadersInit => {
    const activeToken = token || localStorage.getItem(TOKEN_KEY);
    return {
      'Content-Type': 'application/json',
      ...(activeToken ? { Authorization: `Bearer ${activeToken}` } : {}),
    };
  }, [token]);

  const clearLocal = useCallback(() => {
    setToken(null);
    setUser(null);
    setOrganization(null);
    setPermissions(createEmptyPermissionsMatrix());
    localStorage.removeItem(TOKEN_KEY);
  }, []);

  const refreshSession = useCallback(async () => {
    const storedToken = localStorage.getItem(TOKEN_KEY);
    if (!storedToken) {
      setIsLoading(false);
      return;
    }
    try {
      const res = await fetch('/api/business_auth.php?action=me', {
        headers: { Authorization: `Bearer ${storedToken}` },
        credentials: 'include',
      });
      const json = await res.json();
      if (res.ok && json.success && json.authenticated) {
        setToken(storedToken);
        setUser(json.user);
        setOrganization(json.organization);
        setPermissions(json.permissions || createEmptyPermissionsMatrix());
        setSuspendedReason(null);
      } else if (res.status === 403 && (json.code === 'ORGANIZATION_SUSPENDED' || json.code === 'ACCOUNT_SUSPENDED')) {
        setSuspendedReason(json.error || 'Compte ou organisation suspendu(e).');
        clearLocal();
      } else {
        clearLocal();
      }
    } catch {
      clearLocal();
    } finally {
      setIsLoading(false);
    }
  }, [clearLocal]);

  useEffect(() => {
    refreshSession();
  }, [refreshSession]);

  const login = useCallback(
    (payload: {
      token: string;
      user: OrganizationUserPublic;
      organization: Organization;
      permissions: OrganizationPermissionsMatrix;
    }) => {
      localStorage.setItem(TOKEN_KEY, payload.token);
      setToken(payload.token);
      setUser(payload.user);
      setOrganization(payload.organization);
      setPermissions(payload.permissions || createEmptyPermissionsMatrix());
      setSuspendedReason(null);
    },
    []
  );

  const logout = useCallback(async () => {
    try {
      await fetch('/api/business_auth.php?action=logout', {
        method: 'POST',
        credentials: 'include',
      });
    } catch {
      // ignore
    }
    clearLocal();
  }, [clearLocal]);

  const hasGeneralPermission = useCallback(
    (key: GeneralPermissionKey, action: PermissionAction = 'view') => {
      const flags = permissions.general?.[key];
      if (!flags) return false;
      return Boolean(flags[`can_${action}`]);
    },
    [permissions]
  );

  const hasEventModulePermission = useCallback(
    (key: EventModulePermissionKey, action: PermissionAction = 'view') => {
      if (!permissions.general?.events?.can_view) return false;
      const flags = permissions.event_modules?.[key];
      if (!flags) return false;
      return Boolean(flags[`can_${action}`]);
    },
    [permissions]
  );

  return (
    <BusinessAuthContext.Provider
      value={{
        token,
        user,
        organization,
        permissions,
        isAuthenticated: Boolean(token && user && organization),
        isLoading,
        suspendedReason,
        login,
        logout,
        refreshSession,
        hasGeneralPermission,
        hasEventModulePermission,
        getAuthHeaders,
      }}
    >
      {children}
    </BusinessAuthContext.Provider>
  );
}

export function useBusinessAuth() {
  const ctx = useContext(BusinessAuthContext);
  if (!ctx) throw new Error('useBusinessAuth doit être utilisé dans BusinessAuthProvider');
  return ctx;
}
