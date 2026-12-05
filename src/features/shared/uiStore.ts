import { create } from 'zustand';
import type {
  ThemePreference,
  WorkType,
  WorkingStyle,
} from '@/domain/entities';
import {
  loadTimeFormatPreference,
  saveTimeFormatPreference,
} from '@/infrastructure/preferences/devicePreferences';
import type { TimeFormatPreference } from '@/shared/utils/dates';

export type CaptureMode = 'quick_note' | 'start_timer' | 'manual';

export interface ToastItem {
  id: string;
  message: string;
  tone: 'default' | 'success' | 'warning' | 'danger';
  actionLabel?: string;
  onAction?: () => void;
}

export interface OnboardingDraft {
  workType: WorkType;
  workingStyle: WorkingStyle;
  dailyTargetMinutes: number | null;
  dailyReminderEnabled: boolean;
}

export interface CaptureDraft {
  mode: CaptureMode;
  title: string;
  projectId: string | null;
  status: 'completed' | 'in_progress';
}

interface UiState {
  themePreference: ThemePreference;
  setThemePreference: (pref: ThemePreference) => void;

  timeFormatPreference: TimeFormatPreference;
  setTimeFormatPreference: (pref: TimeFormatPreference) => void;
  hydrateDevicePreferences: () => Promise<void>;

  captureSheetOpen: boolean;
  openCaptureSheet: (mode?: CaptureMode) => void;
  closeCaptureSheet: () => void;

  captureDraft: CaptureDraft;
  updateCaptureDraft: (patch: Partial<CaptureDraft>) => void;
  resetCaptureDraft: () => void;

  onboardingDraft: OnboardingDraft;
  updateOnboardingDraft: (patch: Partial<OnboardingDraft>) => void;

  toasts: ToastItem[];
  showToast: (toast: Omit<ToastItem, 'id'>) => void;
  dismissToast: (id: string) => void;
  resetOnSignOut: () => void;
}

const DEFAULT_CAPTURE_DRAFT: CaptureDraft = {
  mode: 'quick_note',
  title: '',
  projectId: null,
  status: 'completed',
};

const DEFAULT_ONBOARDING_DRAFT: OnboardingDraft = {
  workType: 'developer',
  workingStyle: 'deep_focus',
  dailyTargetMinutes: 360,
  dailyReminderEnabled: false,
};

export const useUiStore = create<UiState>((set) => ({
  themePreference: 'system',
  setThemePreference: (themePreference) => set({ themePreference }),

  timeFormatPreference: 'system',
  setTimeFormatPreference: (timeFormatPreference) => {
    set({ timeFormatPreference });
    void saveTimeFormatPreference(timeFormatPreference);
  },
  hydrateDevicePreferences: async () => {
    const timeFormatPreference = await loadTimeFormatPreference();
    set({ timeFormatPreference });
  },

  captureSheetOpen: false,
  openCaptureSheet: (mode) =>
    set((state) => ({
      captureSheetOpen: true,
      captureDraft: mode ? { ...state.captureDraft, mode } : state.captureDraft,
    })),
  closeCaptureSheet: () => set({ captureSheetOpen: false }),

  captureDraft: DEFAULT_CAPTURE_DRAFT,
  updateCaptureDraft: (patch) =>
    set((state) => ({
      captureDraft: { ...state.captureDraft, ...patch },
    })),
  resetCaptureDraft: () => set({ captureDraft: DEFAULT_CAPTURE_DRAFT }),

  onboardingDraft: DEFAULT_ONBOARDING_DRAFT,
  updateOnboardingDraft: (patch) =>
    set((state) => ({
      onboardingDraft: { ...state.onboardingDraft, ...patch },
    })),

  toasts: [],
  showToast: (toast) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((state) => ({
      toasts: [...state.toasts.slice(-2), { ...toast, id }],
    }));
  },
  dismissToast: (id) =>
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    })),

  resetOnSignOut: () =>
    set({
      themePreference: 'system',
      captureSheetOpen: false,
      captureDraft: DEFAULT_CAPTURE_DRAFT,
      onboardingDraft: DEFAULT_ONBOARDING_DRAFT,
      toasts: [],
    }),
}));
