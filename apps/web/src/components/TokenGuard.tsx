"use client";
import { clearSavedSession, isSessionOver, useAuth } from "@/lib/auth";
import { useAuthStore } from "@/store/authStore";
import { setSessionRefresher } from "@/lib/http";
import { claimOfflineCopies } from "@/lib/offlineTrips";
import { useEffect, useRef, useState } from "react";

interface TokenGuardProps {
  children: React.ReactNode;
}

export default function TokenGuard({ children }: TokenGuardProps) {
  const { isAuthenticated, isLoading, logout, user, getToken } = useAuth();
  const { token, setToken, clearAuth } = useAuthStore();
  const tokenCheckInterval = useRef<NodeJS.Timeout | null>(null);
  const latestTokenRef = useRef(token);
  latestTokenRef.current = token;

  // Function to validate and refresh token
  const validateToken = async () => {
    if (!isAuthenticated) {
      clearAuth();
      return;
    }

    try {
      const freshToken = await getToken();

      if (freshToken !== latestTokenRef.current) {
        setToken(freshToken);
      }
    } catch (error: any) {
      console.error('Token validation failed:', error);
      // Force clean re-auth on genuine session expiration or missing refresh token
      if (isSessionOver(error)) {
        clearAuth();
        clearSavedSession();
        logout();
      }
    }
  };

  const validateTokenRef = useRef(validateToken);
  validateTokenRef.current = validateToken;

  // Check token validity on mount and when authentication status changes
  useEffect(() => {
    if (isLoading) return;

    if (isAuthenticated) {
      validateTokenRef.current();
      tokenCheckInterval.current = setInterval(() => {
        validateTokenRef.current();
      }, 5 * 60 * 1000);
    } else {
      clearAuth();
    }

    return () => {
      if (tokenCheckInterval.current) {
        clearInterval(tokenCheckInterval.current);
        tokenCheckInterval.current = null;
      }
    };
  }, [isAuthenticated, isLoading, clearAuth]);

  // Timers stop while a phone sleeps, so check again when the page returns
  useEffect(() => {
    if (isLoading || !isAuthenticated) return;
    const handleVisible = () => {
      if (document.visibilityState === 'visible' && navigator.onLine) validateTokenRef.current();
    };
    document.addEventListener('visibilitychange', handleVisible);
    return () => document.removeEventListener('visibilitychange', handleVisible);
  }, [isAuthenticated, isLoading]);

  // Lets lib/http renew a token the server rejected
  useEffect(() => {
    if (!isAuthenticated) return;
    setSessionRefresher(async () => {
      try {
        const freshToken = await getToken({ fresh: true });
        setToken(freshToken);
        return freshToken;
      } catch (error) {
        if (isSessionOver(error)) return null;
        throw error;
      }
    });
    return () => setSessionRefresher(null);
  }, [isAuthenticated, getToken, setToken]);

  const userId = user?.sub;
  useEffect(() => {
    if (userId) claimOfflineCopies(userId);
  }, [userId]);

  // Global error handler for token expiration
  useEffect(() => {
    const handleUnauthorized = () => {
      if (isAuthenticated) {
        console.warn('Unauthorized access detected, logging out...');
        clearAuth();
        clearSavedSession();
        logout();
      }
    };

    // Listen for custom unauthorized events
    window.addEventListener('auth-unauthorized', handleUnauthorized);

    return () => {
      window.removeEventListener('auth-unauthorized', handleUnauthorized);
    };
  }, [isAuthenticated, logout, clearAuth]);

  return <>{children}</>;
}