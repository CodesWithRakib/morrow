import { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import React, { useCallback, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { PrimaryButton, SecondaryButton } from '@/design-system/components/Buttons';
import { BottomSheet } from '@/design-system/components/Layout';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { RADII, SPACING } from '@/design-system/tokens/spacing';
import { TABULAR_NUMS_STYLE, TYPOGRAPHY } from '@/design-system/tokens/typography';
import {
  formatClockTime,
  formatDateToClockTime,
  pad2,
  parseClockTimeToDate,
  resolveIs24Hour,
  type TimeFormatPreference,
} from '@/shared/utils/dates';

export interface OpenTimePickerRequest {
  title: string;
  value: string;
  timeFormat: TimeFormatPreference;
  onConfirm: (hhmm: string) => void;
}

function SheetTimePickerContent({
  title,
  initialValue,
  timeFormat,
  is24Hour,
  onConfirm,
  onDismiss,
}: {
  title: string;
  initialValue: string;
  timeFormat: TimeFormatPreference;
  is24Hour: boolean;
  onConfirm: (hhmm: string) => void;
  onDismiss: () => void;
}) {
  const { colors } = useTheme();
  const [draftDate, setDraftDate] = useState(() => parseClockTimeToDate(initialValue));
  const hhmm = formatDateToClockTime(draftDate);

  const adjustMinutes = (delta: number) => {
    setDraftDate((prev) => new Date(prev.getTime() + delta * 60 * 1000));
  };

  return (
    <BottomSheet visible onClose={onDismiss} title={title}>
      <View style={styles.sheetBody}>
        <View
          style={[
            styles.clockCard,
            { backgroundColor: colors.secondarySurface, borderColor: colors.border },
          ]}
        >
          <Text style={[TYPOGRAPHY.display, TABULAR_NUMS_STYLE, { color: colors.foreground }]}>
            {formatClockTime(hhmm, timeFormat)}
          </Text>
          <Text style={[TYPOGRAPHY.micro, { color: colors.muted }]}>
            {is24Hour ? '24-hour clock' : '12-hour clock'} · {pad2(draftDate.getHours())}:
            {pad2(draftDate.getMinutes())}
          </Text>
        </View>

        <View style={styles.stepperRow}>
          <SecondaryButton label="-1h" onPress={() => adjustMinutes(-60)} style={{ flex: 1 }} />
          <SecondaryButton label="-15m" onPress={() => adjustMinutes(-15)} style={{ flex: 1 }} />
          <SecondaryButton label="-5m" onPress={() => adjustMinutes(-5)} style={{ flex: 1 }} />
        </View>
        <View style={styles.stepperRow}>
          <SecondaryButton label="+1h" onPress={() => adjustMinutes(60)} style={{ flex: 1 }} />
          <SecondaryButton label="+15m" onPress={() => adjustMinutes(15)} style={{ flex: 1 }} />
          <SecondaryButton label="+5m" onPress={() => adjustMinutes(5)} style={{ flex: 1 }} />
        </View>

        <View style={styles.actionsRow}>
          <SecondaryButton label="Cancel" onPress={onDismiss} style={{ flex: 1 }} />
          <PrimaryButton
            label="Save time"
            onPress={() => {
              onConfirm(hhmm);
              onDismiss();
            }}
            style={{ flex: 1 }}
          />
        </View>
      </View>
    </BottomSheet>
  );
}

/**
 * Launches Android's native imperative clock picker directly on press without
 * re-triggering via React render effects, falling back smoothly to a draggable
 * BottomSheet time selector on iOS, Web, or environments without the native dialog.
 */
export function useTimePickerPrompt() {
  const [fallbackSheet, setFallbackSheet] = useState<OpenTimePickerRequest | null>(null);

  const openTimePicker = useCallback((req: OpenTimePickerRequest) => {
    const is24Hour = resolveIs24Hour(req.timeFormat);

    if (Platform.OS === 'android' && DateTimePickerAndroid?.open) {
      try {
        DateTimePickerAndroid.open({
          value: parseClockTimeToDate(req.value),
          mode: 'time',
          is24Hour,
          onValueChange: (_evt, selected) => {
            if (selected) {
              req.onConfirm(formatDateToClockTime(selected));
            }
          },
          onError: () => {
            setFallbackSheet(req);
          },
        });
        return;
      } catch {
        setFallbackSheet(req);
        return;
      }
    }

    setFallbackSheet(req);
  }, []);

  const timePickerElement = fallbackSheet ? (
    <SheetTimePickerContent
      key={`${fallbackSheet.title}-${fallbackSheet.value}`}
      title={fallbackSheet.title}
      initialValue={fallbackSheet.value}
      timeFormat={fallbackSheet.timeFormat}
      is24Hour={resolveIs24Hour(fallbackSheet.timeFormat)}
      onConfirm={fallbackSheet.onConfirm}
      onDismiss={() => setFallbackSheet(null)}
    />
  ) : null;

  return { openTimePicker, timePickerElement };
}

const styles = StyleSheet.create({
  sheetBody: {
    gap: SPACING.md,
    paddingBottom: SPACING.md,
  },
  clockCard: {
    borderRadius: RADII.surface,
    borderWidth: 1,
    padding: SPACING.lg,
    alignItems: 'center',
    gap: 4,
  },
  stepperRow: {
    flexDirection: 'row',
    gap: SPACING.sm,
  },
  actionsRow: {
    flexDirection: 'row',
    gap: SPACING.md,
    marginTop: SPACING.xs,
  },
});
