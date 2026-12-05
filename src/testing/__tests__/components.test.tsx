import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PrimaryButton } from '@/design-system/components/Buttons';
import { EmptyState } from '@/design-system/components/Feedback';
import { FloatingDock } from '@/design-system/components/FloatingDock';
import { DurationText } from '@/design-system/components/Typography';
import { ThemeProvider, useTheme } from '@/design-system/theme/ThemeProvider';
import { DARK_COLORS, LIGHT_COLORS } from '@/design-system/tokens/colors';

function ThemeProbe() {
  const { colors, resolvedMode } = useTheme();
  return <Text testID="theme-probe">{`${resolvedMode}:${colors.canvas}`}</Text>;
}

describe('Design System & Theme Components', () => {
  test('switches cleanly between light and dark semantic theme tokens', async () => {
    const { getByTestId, rerender } = await render(
      <ThemeProvider preference="light" onChangePreference={() => undefined}>
        <ThemeProbe />
      </ThemeProvider>
    );
    expect(getByTestId('theme-probe').props.children).toBe(`light:${LIGHT_COLORS.canvas}`);

    await rerender(
      <ThemeProvider preference="dark" onChangePreference={() => undefined}>
        <ThemeProbe />
      </ThemeProvider>
    );
    expect(getByTestId('theme-probe').props.children).toBe(`dark:${DARK_COLORS.canvas}`);
  });

  test('renders DurationText, PrimaryButton, EmptyState, and FloatingDock interactions', async () => {
    const onCapture = jest.fn();
    const onTab = jest.fn();
    const onBtn = jest.fn();

    const { getByText, getByLabelText } = await render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 393, height: 852 },
          insets: { top: 24, left: 0, right: 0, bottom: 16 },
        }}
      >
        <ThemeProvider preference="light" onChangePreference={() => undefined}>
          <DurationText seconds={5400} />
          <PrimaryButton label="Save moment" onPress={onBtn} />
          <EmptyState
            illustration="empty-journal"
            title="Nothing yet"
            description="Start capturing"
          />
          <FloatingDock
            activeTab="today"
            onSelectTab={onTab}
            onPressCapture={onCapture}
          />
        </ThemeProvider>
      </SafeAreaProvider>
    );

    expect(getByText('1h 30m')).toBeTruthy();
    await fireEvent.press(getByText('Save moment'));
    expect(onBtn).toHaveBeenCalledTimes(1);

    await fireEvent.press(getByLabelText('Capture a work moment'));
    expect(onCapture).toHaveBeenCalledTimes(1);

    await fireEvent.press(getByLabelText('Journal'));
    expect(onTab).toHaveBeenCalledWith('journal');
  });
});
