import type { ConfigContext, ExpoConfig } from 'expo/config';

type AppEnv = 'development' | 'staging' | 'production';

const APP_ENV = (process.env.EXPO_PUBLIC_APP_ENV as AppEnv | undefined) ?? 'development';

const ENV_META: Record<
  AppEnv,
  { name: string; packageId: string; scheme: string }
> = {
  development: {
    name: 'Morrow (Dev)',
    packageId: 'com.morrow.app.dev',
    scheme: 'morrow-dev',
  },
  staging: {
    name: 'Morrow (Staging)',
    packageId: 'com.morrow.app.staging',
    scheme: 'morrow-staging',
  },
  production: {
    name: 'Morrow',
    packageId: 'com.morrow.app',
    scheme: process.env.EXPO_PUBLIC_APP_SCHEME || 'morrow',
  },
};

export default ({ config }: ConfigContext): ExpoConfig => {
  const meta = ENV_META[APP_ENV] ?? ENV_META.development;

  return {
    ...config,
    name: meta.name,
    slug: 'morrow',
    ...(process.env.EXPO_PUBLIC_EAS_OWNER?.trim()
      ? { owner: process.env.EXPO_PUBLIC_EAS_OWNER.trim() }
      : {}),
    version: '1.0.0',
    orientation: 'portrait',
    scheme: meta.scheme,
    userInterfaceStyle: 'automatic',
    icon: './assets/images/icon.png',
    android: {
      package: meta.packageId,
      versionCode: 1,
      adaptiveIcon: {
        foregroundImage: './assets/images/adaptive-icon.png',
        backgroundColor: '#F5F4EF',
      },
      permissions: ['POST_NOTIFICATIONS', 'SCHEDULE_EXACT_ALARM'],
    },
    ios: {
      bundleIdentifier: meta.packageId,
      supportsTablet: true,
    },
    plugins: [
      'expo-router',
      'expo-sqlite',
      'expo-secure-store',
      'expo-font',
      'expo-sharing',
      'expo-status-bar',
      '@react-native-community/datetimepicker',
      [
        'expo-splash-screen',
        {
          image: './assets/images/splash-icon.png',
          imageWidth: 180,
          resizeMode: 'contain',
          backgroundColor: '#F5F4EF',
          dark: {
            backgroundColor: '#191A17',
          },
        },
      ],
      [
        'expo-notifications',
        {
          color: '#777C63',
        },
      ],
    ],
    experiments: {
      typedRoutes: true,
    },
    extra: {
      appEnv: APP_ENV,
      authEmailVerification: process.env.EXPO_PUBLIC_AUTH_EMAIL_VERIFICATION ?? '',
      eas: {
        projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID?.trim() ?? '',
      },
    },
  };
};
