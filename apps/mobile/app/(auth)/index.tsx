import React, { useState, useMemo, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, StatusBar, TouchableOpacity, Platform, Linking, Animated } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import * as AppleAuthentication from 'expo-apple-authentication';
import { haptics } from '../../src/lib/haptics';
import { useAppTheme } from '../../src/store/theme-store';
import { Button } from '../../src/ui/Button';
import { NstLogo } from '../../src/ui/NstLogo';
import * as WebBrowser from 'expo-web-browser';
import { GoogleSignin } from '@react-native-google-signin/google-signin';
import { useAuthStore } from '../../src/store/auth';
import { apiClient, API_BASE_URL, APP_VERSION } from '../../src/infrastructure/api';
import { useAppConfig } from '../../src/hooks/use-app-config';
import {
  beginMobilePKCETransaction,
  clearActivePKCETransaction,
  exchangeMobilePKCECode,
  getActivePKCECompletion,
  setActivePKCECompletion,
  setActivePKCETransaction,
} from '../../src/lib/oauth-pkce';
import { SUPPORT_EMAIL, PRIVACY_POLICY_URL } from '../../src/infrastructure/config';
import { DevClubBadge } from '../../src/ui/brand/DevClubBadge';
import { DevClubCreditsModal } from '../../src/ui/brand/DevClubCreditsModal';

const MOBILE_OAUTH_REDIRECT_URI = 'nstevents://(auth)/callback';

interface AuthError {
  type: 'INSTITUTIONAL_DOMAIN_NOT_ALLOWED' | 'STUDENT_ACCESS_NOT_AUTHORIZED' | 'GENERIC';
  title: string;
  message: string;
  email?: string;
}

/** Minimal institutional Google Sign-In screen for NST Events mobile. */
export default function LoginGatewayScreen() {
  const router = useRouter();
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const topInset = Math.max(insets.top, Platform.OS === 'android' ? (StatusBar.currentHeight || 24) : 0, 12);
  const bottomInset = Math.max(insets.bottom, 16);
  const setSession = useAuthStore((state) => state.setSession);
  const { data: appConfig } = useAppConfig();
  const isTekronMode = appConfig?.tekronMode === true;
  const [authError, setAuthError] = useState<AuthError | null>(null);
  const [attemptedEmail, setAttemptedEmail] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [appleNotReadyMsg, setAppleNotReadyMsg] = useState(false);
  const appleShakeX = useRef(new Animated.Value(0)).current;
  const [isCreditsOpen, setIsCreditsOpen] = useState(false);

  const handleAppleNotReady = () => {
    void haptics.impactMedium();
    setAppleNotReadyMsg(true);
    appleShakeX.setValue(0);
    Animated.sequence([
      Animated.timing(appleShakeX, { toValue: -8, duration: 45, useNativeDriver: true }),
      Animated.timing(appleShakeX, { toValue: 8, duration: 45, useNativeDriver: true }),
      Animated.timing(appleShakeX, { toValue: -6, duration: 45, useNativeDriver: true }),
      Animated.timing(appleShakeX, { toValue: 6, duration: 45, useNativeDriver: true }),
      Animated.timing(appleShakeX, { toValue: 0, duration: 45, useNativeDriver: true }),
    ]).start();
  };

  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    let active = true;
    AppleAuthentication.isAvailableAsync()
      .then((available) => {
        if (active) setAppleAvailable(available);
      })
      .catch(() => {
        if (active) setAppleAvailable(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleAppleLogin = async () => {
    setLoading(true);
    setAuthError(null);
    try {
      const nonceResp = await fetch(`${API_BASE_URL}/auth/mobile/nonce`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Client-Platform': 'mobile', 'X-App-Version': '1.0.0' },
      });
      if (!nonceResp.ok) {
        throw new Error('Failed to start Apple Sign-In');
      }
      const nonceData = (await nonceResp.json()) as { nonce?: string };
      if (!nonceData?.nonce) {
        throw new Error('Missing server nonce');
      }

      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
        nonce: nonceData.nonce,
      });

      if (!credential.identityToken) {
        throw new Error('Apple Sign-In did not return an identity token');
      }

      const fullName = [credential.fullName?.givenName, credential.fullName?.familyName]
        .filter(Boolean)
        .join(' ')
        .trim();

      const exchangeResp = await fetch(`${API_BASE_URL}/auth/mobile/apple`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Client-Platform': 'mobile', 'X-App-Version': '1.0.0' },
        body: JSON.stringify({
          id_token: credential.identityToken,
          full_name: fullName || undefined,
        }),
      });
      if (!exchangeResp.ok) {
        const errBody = (await exchangeResp.json().catch(() => null)) as { detail?: string; title?: string } | null;
        throw new Error(errBody?.detail || errBody?.title || 'Apple Sign-In failed');
      }

      const tokens = (await exchangeResp.json()) as { access_token?: string; refresh_token?: string };
      if (!tokens.access_token || !tokens.refresh_token) {
        throw new Error('Token exchange failed');
      }

      const userProfile: any = await apiClient('/users/me', {
        headers: { Authorization: `Bearer ${tokens.access_token}` },
      });
      if (!userProfile?.id) {
        throw new Error('Failed to verify user profile');
      }
      await setSession(userProfile.id, tokens.access_token, tokens.refresh_token);

      const pendingDeepLink = useAuthStore.getState().pendingDeepLink;
      if (pendingDeepLink) {
        useAuthStore.getState().setPendingDeepLink(null);
        router.replace(pendingDeepLink as any);
      } else {
        router.replace('/(app)');
      }
    } catch (err: any) {
      if (err?.code === 'ERR_REQUEST_CANCELED') {
        return;
      }
      useAuthStore.getState().setPendingDeepLink(null);
      const rawCode = String(err?.message || '').trim();
      if (rawCode === 'INSTITUTIONAL_DOMAIN_NOT_ALLOWED') {
        setAuthError({
          type: 'INSTITUTIONAL_DOMAIN_NOT_ALLOWED',
          title: 'INSTITUTIONAL DOMAIN NOT ALLOWED',
          message: 'Please sign in with an authorized institutional account or during open fest registration.',
        });
      } else {
        setAuthError({
          type: 'GENERIC',
          title: 'AUTHENTICATION FAILED',
          message: err?.message || 'Failed to complete Apple Sign-In',
        });
      }
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setLoading(true);
    setAuthError(null);
    const currentEmail = attemptedEmail;

    if (Platform.OS === 'web') {
      setAuthError({
        type: 'GENERIC',
        title: 'NATIVE GOOGLE SIGN-IN REQUIRED',
        message: 'Google Sign-In requires native iOS/Android runtime. In Chrome/browser, please use the [ DEV: TEST AS STUDENT ] button below.',
      });
      setLoading(false);
      return;
    }

    try {
      // @react-native-google-signin/google-signin (OSS v16) cannot pass a custom OIDC nonce.
      // Use the server-mediated OAuth2 + PKCE (S256) flow (/auth/google?platform=mobile), which
      // sends a cryptographically random server-issued nonce to Google, verifies it on callback,
      // and returns a single-use PKCE-bound authorization code for /auth/mobile/exchange.
      const pkceTx = await beginMobilePKCETransaction(API_BASE_URL);
      setActivePKCETransaction(pkceTx);
      const authResult = await WebBrowser.openAuthSessionAsync(
        pkceTx.authorizeUrl,
        MOBILE_OAUTH_REDIRECT_URI,
      );

      // If Expo Router mounted /(auth)/callback directly and started (or finished)
      // the single-use PKCE exchange, await that shared completion promise so we
      // never race or bounce back to /(auth).
      const existingCompletion = getActivePKCECompletion();
      if (existingCompletion) {
        const ok = await existingCompletion;
        if (ok) {
          const pendingDeepLink = useAuthStore.getState().pendingDeepLink;
          if (pendingDeepLink) {
            useAuthStore.getState().setPendingDeepLink(null);
            router.replace(pendingDeepLink as any);
          } else {
            router.replace('/(app)');
          }
        }
        return;
      }

      if (authResult.type === 'cancel' || authResult.type === 'dismiss') {
        if (typeof __DEV__ !== 'undefined' && __DEV__) {
          console.log('[Auth] User cancelled OAuth flow');
        }
        return;
      }
      if (authResult.type !== 'success' || !authResult.url) {
        useAuthStore.getState().setPendingDeepLink(null);
        setAuthError({
          type: 'GENERIC',
          title: 'AUTHENTICATION FAILED',
          message: 'Failed to complete Google authentication',
        });
        return;
      }

      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.log('[Auth] Exchanging PKCE authorization code via /auth/mobile/exchange');
      }

      let resolveCompletion!: (ok: boolean) => void;
      const completionPromise = new Promise<boolean>((resolve) => {
        resolveCompletion = resolve;
      });
      setActivePKCECompletion(completionPromise);

      try {
        const exchangeRes = await exchangeMobilePKCECode(
          API_BASE_URL,
          authResult.url,
          pkceTx,
          fetch,
          APP_VERSION,
        );

        if (!exchangeRes?.access_token || !exchangeRes?.refresh_token) {
          resolveCompletion(false);
          useAuthStore.getState().setPendingDeepLink(null);
          setAuthError({
            type: 'GENERIC',
            title: 'AUTHENTICATION FAILED',
            message: 'Token exchange failed',
          });
          return;
        }

        // Fetch user profile to resolve user ID and global role
        const userProfile: any = await apiClient('/users/me', {
          headers: { Authorization: `Bearer ${exchangeRes.access_token}` },
        });

        if (userProfile?.id) {
          if (userProfile.email) {
            setAttemptedEmail(userProfile.email);
          }
          if (typeof __DEV__ !== 'undefined' && __DEV__) {
            console.log('[Auth] Authentication handshake complete for user ID:', userProfile.id);
          }
          await setSession(userProfile.id, exchangeRes.access_token, exchangeRes.refresh_token);
          resolveCompletion(true);

          const pendingDeepLink = useAuthStore.getState().pendingDeepLink;
          if (pendingDeepLink) {
            useAuthStore.getState().setPendingDeepLink(null);
            router.replace(pendingDeepLink as any);
          } else {
            router.replace('/(app)');
          }
          return;
        }

        resolveCompletion(false);
        useAuthStore.getState().setPendingDeepLink(null);
        setAuthError({
          type: 'GENERIC',
          title: 'AUTHENTICATION FAILED',
          message: 'Failed to verify user profile',
        });
        return;
      } catch (innerErr) {
        resolveCompletion(false);
        throw innerErr;
      }
    } catch (err: any) {
      useAuthStore.getState().setPendingDeepLink(null);
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.error('[Auth] OAuth initiation error:', err);
      }

      const rawCode = String(err?.body?.detail || err?.message || '');
      const errorCode = rawCode.replace(/^OAuth authorization failed:\s*/, '').trim();

      if (errorCode === 'INSTITUTIONAL_DOMAIN_NOT_ALLOWED') {
        setAuthError({
          type: 'INSTITUTIONAL_DOMAIN_NOT_ALLOWED',
          title: 'INSTITUTIONAL DOMAIN NOT ALLOWED',
          message:
            'NST Events is restricted to institutional accounts. Please sign in with your @adypu.edu.in or @newtonschool.co Google account.',
        });
      } else if (errorCode === 'STUDENT_ACCESS_NOT_AUTHORIZED') {
        const emailToShow = currentEmail || 'Your account';
        setAuthError({
          type: 'STUDENT_ACCESS_NOT_AUTHORIZED',
          title: 'STUDENT NOT ENROLLED IN DIRECTORY',
          message: `Account Recognized, but Not Enrolled: ${emailToShow} is not listed in the active NST Student Directory.`,
          email: currentEmail,
        });
      } else {
        setAuthError({
          type: 'GENERIC',
          title: 'AUTHENTICATION FAILED',
          message: err?.message || 'Failed to complete Google authentication',
        });
      }
    } finally {
      clearActivePKCETransaction();
      setLoading(false);
    }
  };

  const handleSwitchAccount = async () => {
    try {
      await GoogleSignin.signOut();
    } catch (e) {
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.warn('[Auth] Google sign-out error during account switch:', e);
      }
    }
    setAuthError(null);
    await handleGoogleLogin();
  };

  const handleContactCoordinator = async () => {
    const emailToReport = authError?.email || attemptedEmail || '';
    const subject = encodeURIComponent(`Student Directory Inquiry - ${emailToReport}`);
    const body = encodeURIComponent(
      'Student Name:\nProgram:\nBatch Year:\nStudent ID:\nProblem: Institutional account not authorized in NST Events.'
    );
    const mailtoUrl = `mailto:${SUPPORT_EMAIL}?subject=${subject}&body=${body}`;
    try {
      await Linking.openURL(mailtoUrl);
    } catch (e) {
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.error('[Auth] Failed to open mail client:', e);
      }
    }
  };

  const devToken = process.env.EXPO_PUBLIC_DEV_AUTH_TOKEN;
  const devUserId = process.env.EXPO_PUBLIC_DEV_USER_ID;

  const handleDevStudentLogin = async () => {
    if (!devToken || !devUserId) {
      setAuthError({
        type: 'GENERIC',
        title: 'DEV LOGIN UNAVAILABLE',
        message: 'EXPO_PUBLIC_DEV_AUTH_TOKEN and EXPO_PUBLIC_DEV_USER_ID must be configured in local environment.',
      });
      return;
    }
    setLoading(true);
    setAuthError(null);
    try {
      await setSession(devUserId, devToken, devToken);
      const pendingDeepLink = useAuthStore.getState().pendingDeepLink;
      if (pendingDeepLink) {
        useAuthStore.getState().setPendingDeepLink(null);
        router.replace(pendingDeepLink as any);
      } else {
        router.replace('/(app)');
      }
    } catch (e: any) {
      useAuthStore.getState().setPendingDeepLink(null);
      setAuthError({
        type: 'GENERIC',
        title: 'DEV LOGIN FAILED',
        message: e?.message || 'Failed to initialize dev student session',
      });
    } finally {
      setLoading(false);
    }
  };

  const styles = useMemo(() => StyleSheet.create({
    safeArea: {
      flex: 1,
      backgroundColor: theme.colors.surface,
    },
    container: {
      flex: 1,
      paddingHorizontal: 24,
      justifyContent: 'space-between',
      paddingVertical: 16,
    },
    brandHeader: {
      paddingTop: 8,
    },
    bodySection: {
      marginVertical: 'auto',
      width: '100%',
      gap: 14,
    },
    headline: {
      fontFamily: theme.typography.syneBold,
      fontSize: 28,
      lineHeight: 34,
      color: theme.colors.primary,
      letterSpacing: -0.5,
    },
    bodyText: {
      fontFamily: theme.typography.interRegular,
      fontSize: 15,
      lineHeight: 22,
      color: theme.colors.onSurfaceVariant,
    },
    domainHighlight: {
      fontFamily: theme.typography.interSemiBold,
      color: theme.colors.primary,
    },
    errorBox: {
      backgroundColor: theme.colors.errorContainer,
      borderWidth: 1,
      borderColor: theme.colors.error,
      borderRadius: 12,
      padding: 14,
      marginTop: 4,
    },
    errorTitle: {
      fontFamily: theme.typography.interSemiBold,
      fontSize: 13,
      color: theme.colors.onErrorContainer,
    },
    errorBody: {
      fontFamily: theme.typography.interRegular,
      fontSize: 13,
      lineHeight: 18,
      color: theme.colors.onErrorContainer,
      marginTop: 4,
    },
    errorBtn: {
      marginTop: 10,
      backgroundColor: theme.colors.error,
      borderRadius: 10,
      paddingVertical: 10,
      alignItems: 'center',
    },
    errorBtnText: {
      fontFamily: theme.typography.interSemiBold,
      fontSize: 13,
      color: theme.colors.onError,
    },
    stateBActionContainer: {
      gap: 6,
      marginTop: 8,
    },
    contactBtn: {
      paddingVertical: 6,
      alignItems: 'center',
    },
    contactBtnText: {
      fontFamily: theme.typography.interMedium,
      fontSize: 12,
      color: theme.colors.onErrorContainer,
      textDecorationLine: 'underline',
    },
    footer: {
      gap: 14,
    },
    ctaButton: {
      height: 54,
      borderRadius: 14,
    },
    noticeBox: {
      alignItems: 'center',
      gap: 6,
    },
    noticeText: {
      fontFamily: theme.typography.interRegular,
      fontSize: 12,
      color: theme.colors.onSurfaceVariant,
      textAlign: 'center',
    },
    privacyLink: {
      fontFamily: theme.typography.interMedium,
      fontSize: 12,
      color: theme.colors.primary,
      textDecorationLine: 'underline',
    },
    creditsWrapper: {
      marginTop: 6,
      paddingTop: 10,
      borderTopWidth: 1,
      borderTopColor: theme.colors.borderHairline,
      alignItems: 'center',
      width: '100%',
    },
  }), [theme]);

  return (
    <View style={[styles.safeArea, { paddingTop: topInset, paddingBottom: bottomInset }]}>
      <StatusBar 
        barStyle={theme.mode === 'dark' ? 'light-content' : 'dark-content'} 
        backgroundColor="transparent"
        translucent={Platform.OS === 'android'}
      />
      <View style={styles.container}>
        <View style={styles.brandHeader}>
          <NstLogo size="md" />
        </View>

        <View style={styles.bodySection}>
          <Text style={styles.headline}>Sign in to NST Events</Text>

          <Text style={styles.bodyText}>
            Use your <Text style={styles.domainHighlight}>@adypu.edu.in</Text> or{' '}
            <Text style={styles.domainHighlight}>@newtonschool.co</Text> Google account to discover campus events and mark attendance.
          </Text>

          {authError && (
            <View style={styles.errorBox}>
              <Text style={styles.errorTitle}>{authError.title}</Text>
              <Text style={styles.errorBody}>{authError.message}</Text>

              {authError.type === 'INSTITUTIONAL_DOMAIN_NOT_ALLOWED' && (
                <TouchableOpacity
                  style={styles.errorBtn}
                  onPress={handleSwitchAccount}
                  activeOpacity={0.8}
                >
                  <Text style={styles.errorBtnText}>Switch Google Account</Text>
                </TouchableOpacity>
              )}

              {authError.type === 'STUDENT_ACCESS_NOT_AUTHORIZED' && (
                <View style={styles.stateBActionContainer}>
                  <TouchableOpacity
                    style={styles.errorBtn}
                    onPress={handleSwitchAccount}
                    activeOpacity={0.8}
                  >
                    <Text style={styles.errorBtnText}>Switch Account</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={styles.contactBtn}
                    onPress={handleContactCoordinator}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.contactBtnText}>Contact Academic Coordinator</Text>
                  </TouchableOpacity>
                </View>
              )}

              {authError.type === 'GENERIC' && (
                <TouchableOpacity
                  style={styles.errorBtn}
                  onPress={() => setAuthError(null)}
                  activeOpacity={0.8}
                >
                  <Text style={styles.errorBtnText}>Dismiss</Text>
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>

        <View style={styles.footer}>
          <Button
            title="Continue with Google"
            onPress={handleGoogleLogin}
            loading={loading}
            variant="primary"
            style={styles.ctaButton}
          />

          {Platform.OS === 'ios' && appleAvailable && isTekronMode && (
            <View style={{ width: '100%', gap: 6 }}>
              <Animated.View style={{ transform: [{ translateX: appleShakeX }] }}>
                <AppleAuthentication.AppleAuthenticationButton
                  buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
                  buttonStyle={
                    theme.mode === 'dark'
                      ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
                      : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
                  }
                  cornerRadius={14}
                  style={{ width: '100%', height: 54 }}
                  onPress={handleAppleNotReady}
                />
              </Animated.View>
              {appleNotReadyMsg && (
                <Text
                  accessibilityLiveRegion="polite"
                  style={{
                    fontFamily: theme.typography.interRegular,
                    fontSize: 11,
                    color: theme.colors.onSurfaceVariant,
                    textAlign: 'center',
                  }}
                >
                  This feature is not ready yet.
                </Text>
              )}
            </View>
          )}

          {Platform.OS === 'web' && typeof __DEV__ !== 'undefined' && __DEV__ && !!devToken && !!devUserId && (
            <Button
              title="[ DEV: TEST AS STUDENT (ARJUN MEHTA) ]"
              onPress={handleDevStudentLogin}
              loading={loading}
              variant="secondary"
              style={[styles.ctaButton, { marginTop: 4 }]}
            />
          )}

          <View style={styles.noticeBox}>
            <Text style={styles.noticeText}>For NST students and faculty</Text>
            <TouchableOpacity
              onPress={() => Linking.openURL(PRIVACY_POLICY_URL)}
              activeOpacity={0.7}
              accessibilityRole="link"
              accessibilityLabel="Privacy Policy"
            >
              <Text style={styles.privacyLink}>Privacy Policy</Text>
            </TouchableOpacity>
            <View style={styles.creditsWrapper}>
              <DevClubBadge
                variant="signature"
                size="sm"
                onPress={() => setIsCreditsOpen(true)}
              />
            </View>
          </View>
        </View>
      </View>
      <DevClubCreditsModal
        visible={isCreditsOpen}
        onClose={() => setIsCreditsOpen(false)}
      />
    </View>
  );
}
