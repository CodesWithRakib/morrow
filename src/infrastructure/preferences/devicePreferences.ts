import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import type { TimeFormatPreference } from '@/shared/utils/dates';

const TIME_FORMAT_KEY = 'morrow_time_format_preference';

function isValidTimeFormat(val: string | null | undefined): val is TimeFormatPreference {
  return val === 'system' || val === '12h' || val === '24h';
}

export async function loadTimeFormatPreference(): Promise<TimeFormatPreference> {
  try {
    if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
      const val = localStorage.getItem(TIME_FORMAT_KEY);
      return isValidTimeFormat(val) ? val : 'system';
    }
    const val = await SecureStore.getItemAsync(TIME_FORMAT_KEY);
    return isValidTimeFormat(val) ? val : 'system';
  } catch {
    return 'system';
  }
}

export async function saveTimeFormatPreference(pref: TimeFormatPreference): Promise<void> {
  try {
    if (Platform.OS === 'web' && typeof localStorage !== 'undefined') {
      localStorage.setItem(TIME_FORMAT_KEY, pref);
      return;
    }
    await SecureStore.setItemAsync(TIME_FORMAT_KEY, pref);
  } catch {
    // Non-fatal: in-memory preference still remains active for current session.
  }
}
