import { useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as WebBrowser from 'expo-web-browser';
import { tokens } from '@a-z-talkie/shared';
import { authClient } from '../src/lib/auth-client';
import { apiFetch } from '../src/lib/api';
import { nativeAuthCallbackURL } from '../src/lib/config';
import { clientErrorMessage } from '../src/lib/errors';
import { signInWithGoogleAndroid } from '../src/lib/google-sign-in';
import { captureException } from '../src/lib/sentry';

WebBrowser.maybeCompleteAuthSession();

export default function SignInScreen() {
  const { t } = useTranslation();
  const [busy, setBusy] = useState<'google' | 'apple' | 'email' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [emailOpen, setEmailOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  async function afterSession() {
    const session = await authClient.getSession();
    if (!session.data?.user) {
      setError(t('auth.signInFailed'));
      return;
    }
    router.replace('/');
  }

  async function socialGoogle() {
    setBusy('google');
    setError(null);
    try {
      if (Platform.OS === 'android') {
        const result = await signInWithGoogleAndroid();
        if (!result.ok) {
          if (!result.cancelled) setError(result.error);
          return;
        }
        await afterSession();
        return;
      }
      const callbackURL = await nativeAuthCallbackURL('/');
      const result = await authClient.signIn.social({
        provider: 'google',
        callbackURL,
        newUserCallbackURL: callbackURL,
        errorCallbackURL: await nativeAuthCallbackURL('/sign-in'),
      });
      if (result?.error) {
        captureException(new Error(result.error.message ?? 'auth_failed'), {
          screen: 'sign-in',
          provider: 'google',
          code: (result.error as { code?: string }).code,
        });
        setError(t('auth.signInFailed'));
        return;
      }
      await afterSession();
    } catch (e) {
      setError(clientErrorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function socialApple() {
    setBusy('apple');
    setError(null);
    try {
      const cred = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });
      if (!cred.identityToken) {
        setError(t('auth.signInFailed'));
        return;
      }
      const result = await authClient.signIn.social({
        provider: 'apple',
        idToken: { token: cred.identityToken },
      });
      if (result?.error) {
        captureException(new Error(result.error.message ?? 'auth_failed'), {
          screen: 'sign-in',
          provider: 'apple',
          code: (result.error as { code?: string }).code,
        });
        setError(t('auth.signInFailed'));
        return;
      }
      if (cred.authorizationCode) {
        await apiFetch('/api/v2/me/apple-token', {
          method: 'POST',
          body: JSON.stringify({ authorization_code: cred.authorizationCode }),
        }).catch(() => undefined);
      }
      await afterSession();
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === 'ERR_REQUEST_CANCELED') return;
      setError(clientErrorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  async function emailSignIn() {
    setBusy('email');
    setError(null);
    try {
      const result = await authClient.signIn.email({
        email: email.trim(),
        password,
      });
      if (result?.error) {
        captureException(new Error(result.error.message ?? 'auth_failed'), {
          screen: 'sign-in',
          provider: 'email',
          code: (result.error as { code?: string }).code,
        });
        setError(t('auth.signInFailed'));
        return;
      }
      await afterSession();
    } catch (e) {
      setError(clientErrorMessage(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <View style={styles.root}>
      <Text style={styles.brand}>A-Z Talkie</Text>
      <Text style={styles.title}>{t('auth.signInTitle')}</Text>

      <Pressable
        style={[styles.btn, styles.google]}
        disabled={busy != null}
        onPress={() => void socialGoogle()}
      >
        {busy === 'google' ? (
          <ActivityIndicator color="#1F1F1F" />
        ) : (
          <View style={styles.googleRow}>
            <Text style={styles.googleG}>G</Text>
            <Text style={styles.googleText}>{t('auth.signInGoogle')}</Text>
          </View>
        )}
      </Pressable>

      {Platform.OS === 'ios' ? (
        busy === 'apple' ? (
          <View style={[styles.btn, styles.apple]}>
            <ActivityIndicator color="#fff" />
          </View>
        ) : (
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={AppleAuthentication.AppleAuthenticationButtonType.SIGN_IN}
            buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK}
            cornerRadius={999}
            style={{ width: '100%', height: 48 }}
            onPress={() => void socialApple()}
          />
        )
      ) : null}

      <Pressable onPress={() => setEmailOpen((v) => !v)}>
        <Text style={styles.emailLink}>{t('auth.signInEmail')}</Text>
      </Pressable>

      {emailOpen ? (
        <View style={styles.emailBox}>
          <TextInput
            style={styles.input}
            autoCapitalize="none"
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
            placeholder={t('auth.email')}
            placeholderTextColor={tokens.meta}
          />
          <TextInput
            style={styles.input}
            secureTextEntry
            value={password}
            onChangeText={setPassword}
            placeholder={t('auth.password')}
            placeholderTextColor={tokens.meta}
          />
          <Pressable
            style={[styles.btn, styles.primary]}
            disabled={busy != null}
            onPress={() => void emailSignIn()}
          >
            {busy === 'email' ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.btnText}>{t('auth.signInEmailCta')}</Text>
            )}
          </Pressable>
        </View>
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
  btn: {
    borderRadius: 999,
    paddingVertical: 14,
    alignItems: 'center',
  },
  primary: { backgroundColor: tokens.primary },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  google: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#DADCE0',
  },
  googleRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  googleG: { fontSize: 18, fontWeight: '700', color: '#4285F4' },
  googleText: { color: '#1F1F1F', fontSize: 16, fontWeight: '600' },
  apple: { backgroundColor: '#000' },
  emailLink: {
    textAlign: 'center',
    color: tokens.primary,
    fontWeight: '600',
    fontSize: 15,
  },
  emailBox: { gap: 10 },
  input: {
    borderWidth: 1,
    borderColor: tokens.line,
    borderRadius: 12,
    padding: 14,
    backgroundColor: tokens.input,
    color: tokens.ink,
    fontSize: 16,
  },
  error: { color: tokens.attention, textAlign: 'center' },
});
