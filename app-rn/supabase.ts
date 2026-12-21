import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import * as SecureStore from 'expo-secure-store';

// The publishable key is intended for public mobile clients. Never put a
// service_role or secret key in this app. Expo env vars may override defaults.
const SUPABASE_URL =
  process.env.EXPO_PUBLIC_SUPABASE_URL ?? 'https://ffciifhgodnhhnuokzdt.supabase.co';
const SUPABASE_PUBLISHABLE_KEY =
  process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? 'sb_publishable_lt9TMyxxl0hVf-BNrNrtHg_dZq4EVor';

const secureStorage = {
  getItem: (key: string) => SecureStore.getItemAsync(key),
  setItem: (key: string, value: string) => SecureStore.setItemAsync(key, value),
  removeItem: (key: string) => SecureStore.deleteItemAsync(key),
};

// Default to standalone mode on this conversion branch. A later approved server phase must set EXPO_PUBLIC_LOCAL_ONLY=false.
export const isLocalOnlyMode = process.env.EXPO_PUBLIC_LOCAL_ONLY !== 'false';

export const supabase: SupabaseClient | null = !isLocalOnlyMode && SUPABASE_PUBLISHABLE_KEY
  ? createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        storage: secureStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    })
  : null;

export const isSupabaseConfigured = Boolean(supabase);
