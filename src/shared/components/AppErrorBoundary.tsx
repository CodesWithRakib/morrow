import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { PrimaryButton } from '@/design-system/components/Buttons';
import { LIGHT_COLORS } from '@/design-system/tokens/colors';
import { SPACING } from '@/design-system/tokens/spacing';
import { TYPOGRAPHY } from '@/design-system/tokens/typography';
import { logger } from '@/shared/utils/logger';

interface State {
  hasError: boolean;
  message: string;
}

export class AppErrorBoundary extends React.Component<
  { children: React.ReactNode },
  State
> {
  override state: State = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      message: error.message || 'An unexpected interface error occurred.',
    };
  }

  override componentDidCatch(error: Error) {
    logger.error('Uncaught UI ErrorBoundary exception', error);
  }

  override render() {
    if (this.state.hasError) {
      return (
        <View style={styles.container}>
          <Text style={[TYPOGRAPHY.h2, { color: LIGHT_COLORS.foreground }]}>
            Morrow hit an unexpected bump
          </Text>
          <Text style={[TYPOGRAPHY.body, { color: LIGHT_COLORS.muted, textAlign: 'center' }]}>
            {this.state.message}
          </Text>
          <PrimaryButton
            label="Reload Screen"
            onPress={() => this.setState({ hasError: false, message: '' })}
          />
        </View>
      );
    }

    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: LIGHT_COLORS.canvas,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.xl,
    gap: SPACING.md,
  },
});
