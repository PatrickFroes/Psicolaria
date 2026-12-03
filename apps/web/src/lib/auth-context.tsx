'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch, setAccessToken } from './api';

export interface AuthUserMe {
  id: string;
  name: string;
  email: string;
  birthDate: string | null;
  role: 'PATIENT' | 'PSYCHOLOGIST' | 'ADMIN';
  onboardingComplete: boolean;
  googleOAuthConfigured: boolean;
  googleIntegration: {
    googleEmail: string;
    calendarSyncEnabled: boolean;
    privacyMode: 'DISCREET' | 'STANDARD';
    dedicatedCalendarId: string | null;
  } | null;
  psychologistProfile: {
    id: string;
    slug: string;
    crpNumber: string | null;
    crpStatus: 'NOT_SUBMITTED' | 'PENDING' | 'VERIFIED' | 'REJECTED';
    headline: string | null;
    specialties: string[];
    approaches: string[];
    inviteCode: string;
    avatarUrl: string | null;
    taxRegime: 'PF_RECEITA_SAUDE' | 'PJ_NFSE';
  } | null;
  patientProfile: {
    id: string;
    preferredApproaches: string[];
    mainGoals: string[];
    shareMoodWithPsychologist: boolean;
    calendarPrivacyMode: 'DISCREET' | 'STANDARD';
  } | null;
}

interface AuthContextValue {
  user: AuthUserMe | null;
  loading: boolean;
  refreshMe: () => Promise<AuthUserMe | null>;
  applyAccessToken: (token: string) => Promise<AuthUserMe | null>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<AuthUserMe | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshMe = useCallback(async () => {
    try {
      const me = await apiFetch<AuthUserMe>('/auth/me');
      setUser(me);
      return me;
    } catch {
      setUser(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  const applyAccessToken = useCallback(
    async (token: string) => {
      setAccessToken(token);
      return refreshMe();
    },
    [refreshMe],
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST', body: JSON.stringify({}) }, false);
    } catch {
      // ignora
    }
    setAccessToken(null);
    setUser(null);
  }, []);

  useEffect(() => {
    refreshMe();
  }, [refreshMe]);

  return (
    <AuthContext.Provider value={{ user, loading, refreshMe, applyAccessToken, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth deve ser usado dentro de AuthProvider.');
  return ctx;
}
