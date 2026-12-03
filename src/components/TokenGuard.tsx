"use client";
import { useAuth0 } from "@auth0/auth0-react";
import { useAuthStore } from "@/store/authStore";
import { useEffect, useRef, useState } from "react";

interface TokenGuardProps {
  children: React.ReactNode;
}

export default function TokenGuard({ children }: TokenGuardProps) {
  const { isAuthenticated, isLoading, logout, getAccessTokenSilently } = useAuth0();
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
      const freshToken = await getAccessTokenSilently({
        cacheMode: 'on',
      });

      if (freshToken !== latestTokenRef.current) {
        setToken(freshToken);
      }
    } catch (error: any) {
      console.error('Token validation failed:', error);
      const authErrorCode = error?.error;
      // Only force logout on genuine auth expiration, not transient network hiccups
      if (
        authErrorCode === 'login_required' ||
        authErrorCode === 'consent_required' ||
        authErrorCode === 'invalid_grant'
      ) {
        clearAuth();
        logout({
          logoutParams: { returnTo: window.location.origin },
        });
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

  // Global error handler for token expiration
  useEffect(() => {
    const handleUnauthorized = () => {
      if (isAuthenticated) {
        console.warn('Unauthorized access detected, logging out...');
        clearAuth();
        logout({
          logoutParams: { returnTo: window.location.origin },
        });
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