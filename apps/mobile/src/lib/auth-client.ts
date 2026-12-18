import { Platform } from 'react-native';
import { createAuthClient } from 'better-auth/react';
import { expoClient } from '@better-auth/expo/client';
import * as SecureStore from 'expo-secure-store';
import { API_BASE_URL, APP_SCHEME } from './config';

export const authClient = createAuthClient({
  baseURL: API_BASE_URL,
  plugins: [
    expoClient({
      scheme: APP_SCHEME,
      storagePrefix: 'aztalkie',
      storage: SecureStore,
      // Keep Chrome Custom Tabs alive through Google 2FA on Android.
      webBrowserOptions:
        Platform.OS === 'android' ? { showInRecents: true } : undefined,
    }),
  ],
});

export const { useSession, signIn, signOut } = authClient;
