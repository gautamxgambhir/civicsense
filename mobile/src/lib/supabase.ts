import 'react-native-url-polyfill/auto';
import { createClient } from '@supabase/supabase-js';
import { AppState, Platform } from 'react-native';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config';
import { secureStorage } from './secure-storage';

/**
 * One Supabase client for the app. It uses the public anon key plus the signed-in
 * user's token, so row-level security decides what every query may see or change.
 * Sessions are kept in the Android Keystore and refreshed while the app is open.
 */
export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY || 'not-configured', {
  auth: {
    storage: secureStorage,
    storageKey: 'civicsense-auth',
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: false,
    flowType: 'pkce',
  },
  global: { headers: { 'x-client-info': 'civicsense-android/1.0' } },
});

if (Platform.OS !== 'web') {
  // Refresh tokens only while the app is in the foreground (Supabase's guidance for React Native).
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

export async function accessToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}
