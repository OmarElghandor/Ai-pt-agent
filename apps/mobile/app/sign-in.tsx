import { useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import * as WebBrowser from 'expo-web-browser';
import { tokens } from '@a-z-talkie/shared';
import { authClient } from '../src/lib/auth-client';
import { API_BASE_URL, OAUTH_BROWSER_BASE_URL } from '../src/lib/config';
import { signInWithGoogleAndroid } from '../src/lib/google-sign-in';

WebBrowser.maybeCompleteAuthSession();

export default function SignInScreen() {
  const { t } = useTranslation();
  const [busy, setBusy] = useState<'google' | 'apple' | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function socialGoogle() {
    setBusy('google');
    setError(null);
    try {
      if (Platform.OS === 'android' && __DEV__) {
        const outcome = await signInWithGoogleAndroid();
        if (!outcome.ok) {
          setError(outcome.error);
          return;
        }
      } else {
        const result = await authClient.signIn.social({
          provider: 'google',
          callbackURL: '/',
          newUserCallbackURL: '/',
          errorCallbackURL: '/sign-in',
        });
        if (result?.error) {
          setError(result.error.message || t('auth.signInFailed'));
          return;
        }
      }

      const session = await authClient.getSession();
      if (!session.data?.user) {
        setError(t('auth.signInFailed'));
        return;
      }
      router.replace('/');
    } catch (e) {
      setError(formatReachError(e));
    } finally {
      setBusy(null);
    }
  }

  async function socialApple() {
    setBusy('apple');
    setError(null);
    try {
      const result = await authClient.signIn.social({
        provider: 'apple',
        callbackURL: '/',
      });
      if (result?.error) {
        setError(result.error.message || t('auth.signInFailed'));
        return;
      }
      const session = await authClient.getSession();
      if (!session.data?.user) {
        setError(t('auth.signInFailed'));
        return;
      }
      router.replace('/');
    } catch (e) {
      setError(formatReachError(e));
    } finally {
      setBusy(null);
    }
  }

  function formatReachError(e: unknown): string {
    const raw = e instanceof Error ? e.message : String(e);
    if (
      /ConnectException|Network request failed|Failed to connect|ECONNREFUSED/i.test(
        raw,
      )
    ) {
      return `Can’t reach ${API_BASE_URL}. Is next dev on :3000?`;
    }
    return raw;
  }

  return (
    <View style={styles.root}>
      <Text style={styles.brand}>A-Z Talkie</Text>
      <Text style={styles.title}>{t('auth.signInTitle')}</Text>
      {__DEV__ ? (
        <Text style={styles.meta} numberOfLines={3}>
          API {API_BASE_URL}
          {Platform.OS === 'android'
            ? `\nOAuth ${OAUTH_BROWSER_BASE_URL}`
            : ''}
        </Text>
      ) : null}

      <Pressable
        style={[styles.btn, styles.primary]}
        disabled={busy != null}
        onPress={() => void socialGoogle()}
      >
        {busy === 'google' ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <Text style={styles.btnText}>{t('auth.signInGoogle')}</Text>
        )}
      </Pressable>

      {Platform.OS === 'ios' ? (
        <Pressable
          style={[styles.btn, styles.secondary]}
          disabled={busy != null}
          onPress={() => void socialApple()}
        >
          {busy === 'apple' ? (
            <ActivityIndicator color={tokens.ink} />
          ) : (
            <Text style={[styles.btnText, { color: tokens.ink }]}>
              {t('auth.signInApple')}
            </Text>
          )}
        </Pressable>
      ) : null}

      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: tokens.paper,
    paddingHorizontal: 24,
    justifyContent: 'center',
    gap: 16,
  },
  brand: {
    fontSize: 32,
    fontWeight: '700',
    color: tokens.primary,
    textAlign: 'center',
    marginBottom: 8,
  },
  title: {
    fontSize: 20,
    color: tokens.ink,
    textAlign: 'center',
    marginBottom: 8,
  },
  meta: {
    fontSize: 11,
    color: tokens.meta,
    textAlign: 'center',
  },
  btn: {
    borderRadius: 999,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primary: { backgroundColor: tokens.primary },
  secondary: { backgroundColor: tokens.nested },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  error: { color: tokens.danger, textAlign: 'center' },
});
