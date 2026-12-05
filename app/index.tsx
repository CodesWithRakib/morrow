import { Redirect } from 'expo-router';
import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { useAuth } from '@/features/shared/useAuthAndSync';

export default function EntryGate() {
  const { isReady, user, profile, profileLoading } = useAuth();
  const { colors } = useTheme();

  if (!isReady || (user && profileLoading)) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.canvas,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <ActivityIndicator size="large" color={colors.primaryOlive} />
      </View>
    );
  }

  if (!user) {
    return <Redirect href="/(onboarding)/welcome" />;
  }

  if (!profile?.onboarding_completed) {
    return <Redirect href="/(onboarding)/first-project" />;
  }

  return <Redirect href="/(tabs)/today" />;
}
