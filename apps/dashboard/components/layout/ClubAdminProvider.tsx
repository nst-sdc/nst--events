'use client';
/* eslint-disable react-hooks/set-state-in-effect */

import React, { createContext, useContext, useState, useEffect, ReactNode, useMemo, useCallback } from 'react';
import { QueryClient, QueryClientProvider, QueryClientContext } from '@tanstack/react-query';
import { useCurrentUser } from '../../hooks/useCurrentUser';

interface ClubAdminContextType {
  isClubAdminMode: boolean;
  setClubAdminMode: (active: boolean) => void;
  activeClubId: string | null;
  setActiveClubId: (clubId: string) => void;
  managedClubs: { id: string; name: string }[];
  isHydrated: boolean;
}

const ClubAdminContext = createContext<ClubAdminContextType | undefined>(undefined);

function QueryBoundary({ children }: { children: ReactNode }) {
  const existingClient = useContext(QueryClientContext);
  const [fallbackClient] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));

  if (!existingClient) {
    return <QueryClientProvider client={fallbackClient}>{children}</QueryClientProvider>;
  }

  return <>{children}</>;
}

function safeGetStorage(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
      return window.localStorage.getItem(key);
    }
  } catch {
    // Ignore storage errors in restricted/testing environments
  }
  return null;
}

function safeSetStorage(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
      window.localStorage.setItem(key, value);
    }
  } catch {
    // Ignore storage errors in restricted/testing environments
  }
}

function safeRemoveStorage(key: string): void {
  try {
    if (typeof window !== 'undefined' && typeof window.localStorage !== 'undefined') {
      window.localStorage.removeItem(key);
    }
  } catch {
    // Ignore storage errors in restricted/testing environments
  }
}

function ClubAdminInner({ children }: { children: ReactNode }) {
  const { data: user, isLoading: isUserLoading } = useCurrentUser();
  
  const [isStorageLoaded, setIsStorageLoaded] = useState(false);
  const [isClubAdminMode, setIsClubAdminMode] = useState(false);
  const [activeClubId, setActiveClubId] = useState<string | null>(null);

  const managedClubs = useMemo(() => {
    if (!user?.club_memberships) return [];
    return user.club_memberships
      .filter(m => m.role === 'CLUB_ADMIN')
      .map(m => ({ id: m.club_id, name: m.club_name }));
  }, [user]);

  useEffect(() => {
    const storedMode = safeGetStorage('nst_club_admin_mode');
    const storedClubId = safeGetStorage('nst_active_club_id');
    
    if (storedMode === 'true') {
      setIsClubAdminMode(true);
    }
    if (storedClubId) {
      setActiveClubId(storedClubId);
    }
    setIsStorageLoaded(true);
  }, []);

  const isHydrated = isStorageLoaded && !isUserLoading;

  // Ensure activeClubId is valid when managedClubs change or initially load
  useEffect(() => {
    if (isHydrated && managedClubs.length > 0) {
      if (!activeClubId || !managedClubs.some(c => c.id === activeClubId)) {
        setActiveClubId(managedClubs[0].id);
        safeSetStorage('nst_active_club_id', managedClubs[0].id);
      }
    }
    // If they have no managed clubs but somehow are in admin mode, turn it off
    if (isHydrated && managedClubs.length === 0 && isClubAdminMode) {
      setIsClubAdminMode(false);
      safeRemoveStorage('nst_club_admin_mode');
    }
  }, [isHydrated, managedClubs, activeClubId, isClubAdminMode]);

  const handleSetMode = useCallback((active: boolean) => {
    setIsClubAdminMode(active);
    safeSetStorage('nst_club_admin_mode', active ? 'true' : 'false');
  }, []);

  const handleSetClub = useCallback((clubId: string) => {
    setActiveClubId(clubId);
    safeSetStorage('nst_active_club_id', clubId);
  }, []);

  const contextValue = useMemo(() => ({
    isClubAdminMode,
    setClubAdminMode: handleSetMode,
    activeClubId,
    setActiveClubId: handleSetClub,
    managedClubs,
    isHydrated,
  }), [isClubAdminMode, handleSetMode, activeClubId, handleSetClub, managedClubs, isHydrated]);

  return (
    <ClubAdminContext.Provider value={contextValue}>
      {children}
    </ClubAdminContext.Provider>
  );
}

export function ClubAdminProvider({ children }: { children: ReactNode }) {
  return (
    <QueryBoundary>
      <ClubAdminInner>{children}</ClubAdminInner>
    </QueryBoundary>
  );
}

export function useClubAdmin() {
  const context = useContext(ClubAdminContext);
  if (context === undefined) {
    throw new Error('useClubAdmin must be used within a ClubAdminProvider');
  }
  return context;
}
