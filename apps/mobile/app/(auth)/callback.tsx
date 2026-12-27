import React, { useEffect, useRef } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { API_BASE_URL, APP_VERSION, apiClient } from '../../src/infrastructure/api';
import {
  clearActivePKCETransaction,
  exchangeMobilePKCECode,
  getActivePKCECompletion,
  getActivePKCETransaction,
  setActivePKCECompletion,
} from '../../src/lib/oauth-pkce';
import { useAuthStore } from '../../src/store/auth';
import { useAppTheme } from '../../src/store/theme-store';

/**
 * Handles the canonical OAuth2 PKCE redirect deep link `nstevents://(auth)/callback`
 * without racing `WebBrowser.openAuthSessionAsync` in `(auth)/index.tsx` or
 * bouncing an already-authenticating user back to the login screen.
 */
export default function OAuthCallbackScreen() {
  const router = useRouter();
  const theme = useAppTheme();
  const params = useLocalSearchParams<{ code?: string; error?: string }>();
  const setSession = useAuthStore((state) => state.setSession);
  const handledRef = useRef(false);

  useEffect(() => {
    WebBrowser.maybeCompleteAuthSession();
  }, []);

  useEffect(() => {
    if (handledRef.current) return;
    handledRef.current = true;

    const rawCode = Array.isArray(params.code) ? params.code[0] : params.code;
    const rawError = Array.isArray(params.error) ? params.error[0] : params.error;

    const finishRedirect = (authenticated: boolean) => {
      if (authenticated || useAuthStore.getState().isLoggedIn) {
        const pendingDeepLink = useAuthStore.getState().pendingDeepLink;
        if (pendingDeepLink) {
          useAuthStore.getState().setPendingDeepLink(null);
          router.replace(pendingDeepLink as any);
          return;
        }
        router.replace('/(app)');
        return;
      }
      router.replace('/(auth)');
    };

    const existingCompletion = getActivePKCECompletion();
    if (existingCompletion) {
      void existingCompletion.then((ok) => finishRedirect(ok));
      return;
    }

    if (useAuthStore.getState().isLoggedIn) {
      finishRedirect(true);
      return;
    }

    const activeTx = getActivePKCETransaction();
    if (!activeTx || !activeTx.verifier || rawError || !rawCode) {
      finishRedirect(false);
      return;
    }

    const callbackUrl = `nstevents://(auth)/callback?code=${encodeURIComponent(rawCode)}`;
    const completion = (async (): Promise<boolean> => {
      try {
        const exchangeRes = await exchangeMobilePKCECode(
          API_BASE_URL,
          callbackUrl,
          activeTx,
          fetch,
          APP_VERSION,
        );
        const userProfile: any = await apiClient('/users/me', {
          headers: { Authorization: `Bearer ${exchangeRes.access_token}` },
        });
        if (userProfile?.id) {
          await setSession(userProfile.id, exchangeRes.access_token, exchangeRes.refresh_token);
          return true;
        }
        return false;
      } catch (err) {
        if (typeof __DEV__ !== 'undefined' && __DEV__) {
          console.error('[Auth] OAuth callback exchange failed:', err);
        }
        return false;
      } finally {
        clearActivePKCETransaction();
      }
    })();

    setActivePKCECompletion(completion);
    void completion.then((ok) => finishRedirect(ok));
  }, [params.code, params.error, router, setSession]);

  return (
    <View style={[styles.container, { backgroundColor: theme.colors.surface }]}>
      <ActivityIndicator size="large" color={theme.colors.primary} />
      <Text style={[styles.label, { color: theme.colors.onSurfaceVariant }]}>
        Completing sign-in...
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  label: {
    fontSize: 14,
  },
});
