import { fireEvent, render, waitFor } from '@testing-library/react-native';
import React from 'react';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PrimaryButton } from '@/design-system/components/Buttons';
import { ConfirmDialog, EmptyState, ErrorState } from '@/design-system/components/Feedback';
import {
  FloatingDock,
  getDockFooterPaddingBottom,
} from '@/design-system/components/FloatingDock';
import { TextField } from '@/design-system/components/Inputs';
import { BottomSheet } from '@/design-system/components/Layout';
import { ActivityRow } from '@/design-system/components/Lists';
import { DurationText } from '@/design-system/components/Typography';
import { ThemeProvider, useTheme } from '@/design-system/theme/ThemeProvider';
import { DARK_COLORS, LIGHT_COLORS } from '@/design-system/tokens/colors';

jest.mock('expo-router', () => ({
  useRouter: () => ({ back: jest.fn(), push: jest.fn(), replace: jest.fn() }),
}));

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

    expect(getByLabelText('Today').props.accessibilityState).toEqual({ selected: true });
    expect(getByLabelText('Journal').props.accessibilityState).toEqual({ selected: false });
    expect(getDockFooterPaddingBottom(48)).toBe(52);
    expect(getDockFooterPaddingBottom(0)).toBe(8);

    await fireEvent.press(getByLabelText('Journal'));
    expect(onTab).toHaveBeenCalledWith('journal');
  });

  test(
    'renders draggable BottomSheet with drag handle, close action, and submit-lock dismissal guard',
    async () => {
      const onClose = jest.fn();

      const { getByLabelText, getByText, rerender } = await render(
        <SafeAreaProvider
          initialMetrics={{
            frame: { x: 0, y: 0, width: 393, height: 852 },
            insets: { top: 24, left: 0, right: 0, bottom: 16 },
          }}
        >
          <ThemeProvider preference="light" onChangePreference={() => undefined}>
            <BottomSheet visible title="Capture a moment." onClose={onClose} dismissDisabled>
              <Text>Sheet Content</Text>
            </BottomSheet>
          </ThemeProvider>
        </SafeAreaProvider>
      );

      expect(getByLabelText('Drag handle')).toBeTruthy();
      expect(getByText('Sheet Content')).toBeTruthy();

      await fireEvent.press(getByLabelText('Close bottom sheet'));
      expect(onClose).not.toHaveBeenCalled();

      await rerender(
        <SafeAreaProvider
          initialMetrics={{
            frame: { x: 0, y: 0, width: 393, height: 852 },
            insets: { top: 24, left: 0, right: 0, bottom: 16 },
          }}
        >
          <ThemeProvider preference="light" onChangePreference={() => undefined}>
            <BottomSheet visible title="Capture a moment." onClose={onClose} dismissDisabled={false}>
              <Text>Sheet Content</Text>
            </BottomSheet>
          </ThemeProvider>
        </SafeAreaProvider>
      );

      await fireEvent.press(getByLabelText('Close bottom sheet'));
      await waitFor(() => {
        expect(onClose).toHaveBeenCalledTimes(1);
      });
    },
    15000
  );

  test('renders ErrorState retry, ConfirmDialog actions, accessible TextField, and human-readable ActivityRow duration', async () => {
    const onRetry = jest.fn();
    const onConfirm = jest.fn();
    const onCancel = jest.fn();
    const onActivityPress = jest.fn();

    const { getByText, getByLabelText } = await render(
      <SafeAreaProvider
        initialMetrics={{
          frame: { x: 0, y: 0, width: 393, height: 852 },
          insets: { top: 24, left: 0, right: 0, bottom: 16 },
        }}
      >
        <ThemeProvider preference="light" onChangePreference={() => undefined}>
          <ErrorState message="Sync hiccup" onRetry={onRetry} />
          <TextField label="Task title" placeholder="Enter title" />
          <ActivityRow
            activity={{
              id: 'act-1',
              user_id: 'u-1',
              project_id: null,
              title: 'Ship API audit',
              description: '',
              activity_date: '2026-12-05',
              status: 'completed',
              source: 'manual',
              version: 1,
              created_at: '2026-12-05T10:00:00.000Z',
              updated_at: '2026-12-05T10:00:00.000Z',
              deleted_at: null,
              project: null,
              sessions: [],
              total_duration_seconds: 5400,
            }}
            onPress={onActivityPress}
          />
          <ConfirmDialog
            visible
            title="Discard changes?"
            message="Unsaved edits will be lost."
            confirmLabel="Discard"
            onConfirm={onConfirm}
            onCancel={onCancel}
          />
        </ThemeProvider>
      </SafeAreaProvider>
    );

    await fireEvent.press(getByText('Retry'));
    expect(onRetry).toHaveBeenCalledTimes(1);

    expect(getByLabelText('Task title')).toBeTruthy();
    expect(getByLabelText(/Ship API audit.*1h 30m/)).toBeTruthy();

    await fireEvent.press(getByText('Discard'));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    await fireEvent.press(getByText('Cancel'));
    expect(onCancel).toHaveBeenCalledTimes(1);
    await fireEvent.press(getByLabelText('Dismiss dialog'));
    expect(onCancel).toHaveBeenCalledTimes(2);
  });
});
