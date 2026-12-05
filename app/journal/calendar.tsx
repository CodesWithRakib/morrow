import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { FilterChip, IconButton, SecondaryButton } from '@/design-system/components/Buttons';
import { EmptyState, ErrorState, LoadingSkeleton } from '@/design-system/components/Feedback';
import { ScreenContainer, ScreenHeader } from '@/design-system/components/Layout';
import { ActivityRow } from '@/design-system/components/Lists';
import { SectionHeading } from '@/design-system/components/Typography';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { RADII, SPACING, TOUCH_TARGET } from '@/design-system/tokens/spacing';
import { TABULAR_NUMS_STYLE, TYPOGRAPHY } from '@/design-system/tokens/typography';
import { useAuth } from '@/features/shared/useAuthAndSync';
import { activityRepository } from '@/infrastructure/sqlite/repositories/activityRepository';
import {
  formatFullDate,
  getMonthGridDates,
  parseLocalDate,
  toLocalDateString,
} from '@/shared/utils/dates';

const WEEKDAY_LABELS_MON = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEKDAY_LABELS_SUN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export default function CalendarViewScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { user, profile } = useAuth();
  const weekStartsOn = profile?.week_starts_on ?? 1;

  const today = new Date();
  const [cursorYear, setCursorYear] = useState(today.getFullYear());
  const [cursorMonth, setCursorMonth] = useState(today.getMonth());
  const [selectedDate, setSelectedDate] = useState(toLocalDateString(today));

  const monthCountsQuery = useQuery({
    queryKey: ['calendarCounts', user?.id, cursorYear, cursorMonth],
    enabled: Boolean(user?.id),
    queryFn: () =>
      activityRepository.getMonthActivityCounts(user!.id, cursorYear, cursorMonth),
  });

  const dayActivitiesQuery = useQuery({
    queryKey: ['activities', 'byDate', user?.id, selectedDate],
    enabled: Boolean(user?.id),
    queryFn: () => activityRepository.listByDate(user!.id, selectedDate),
  });

  const gridDates = useMemo(
    () => getMonthGridDates(cursorYear, cursorMonth, weekStartsOn),
    [cursorYear, cursorMonth, weekStartsOn]
  );

  const monthTitle = useMemo(() => {
    return new Date(cursorYear, cursorMonth, 15).toLocaleDateString(undefined, {
      month: 'long',
      year: 'numeric',
    });
  }, [cursorYear, cursorMonth]);

  const shiftMonth = (delta: number) => {
    const next = new Date(cursorYear, cursorMonth + delta, 1);
    setCursorYear(next.getFullYear());
    setCursorMonth(next.getMonth());
  };

  const weekdayLabels = weekStartsOn === 1 ? WEEKDAY_LABELS_MON : WEEKDAY_LABELS_SUN;
  const counts = monthCountsQuery.data ?? {};
  const todayStr = toLocalDateString();
  const dayActivities = dayActivitiesQuery.data ?? [];

  return (
    <ScreenContainer>
      <ScreenHeader
        title="Calendar"
        rightSlot={
          selectedDate !== todayStr ||
          cursorYear !== today.getFullYear() ||
          cursorMonth !== today.getMonth() ? (
            <FilterChip
              label="Today"
              selected={false}
              onPress={() => {
                const now = new Date();
                setCursorYear(now.getFullYear());
                setCursorMonth(now.getMonth());
                setSelectedDate(toLocalDateString(now));
              }}
            />
          ) : null
        }
      />

      <View style={styles.content}>
        {monthCountsQuery.isError ? (
          <ErrorState
            message="Could not load calendar indicators."
            onRetry={() => monthCountsQuery.refetch()}
          />
        ) : null}
        <View style={styles.monthHeader}>
          <IconButton
            accessibilityLabel="Previous month"
            variant="surface"
            icon={<ChevronLeft size={20} color={colors.foreground} />}
            onPress={() => shiftMonth(-1)}
          />
          <Text style={[TYPOGRAPHY.h2, { color: colors.foreground }]}>{monthTitle}</Text>
          <IconButton
            accessibilityLabel="Next month"
            variant="surface"
            icon={<ChevronRight size={20} color={colors.foreground} />}
            onPress={() => shiftMonth(1)}
          />
        </View>

        <View
          style={[
            styles.calendarCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.weekHeader}>
            {weekdayLabels.map((lbl) => (
              <Text
                key={lbl}
                style={[
                  TYPOGRAPHY.micro,
                  { color: colors.muted, flex: 1, textAlign: 'center' },
                ]}
              >
                {lbl}
              </Text>
            ))}
          </View>

          <View style={styles.grid}>
            {gridDates.map((dateStr) => {
              const d = parseLocalDate(dateStr);
              const inMonth = d.getMonth() === cursorMonth;
              const isSelected = dateStr === selectedDate;
              const isToday = dateStr === todayStr;
              const count = counts[dateStr] ?? 0;

              return (
                <Pressable
                  key={dateStr}
                  onPress={() => setSelectedDate(dateStr)}
                  accessibilityRole="button"
                  accessibilityLabel={`${dateStr}, ${count} recorded activities`}
                  accessibilityState={{ selected: isSelected }}
                  style={[
                    styles.dayCell,
                    isSelected && { backgroundColor: colors.primaryOlive },
                    !isSelected && isToday && {
                      borderWidth: 1,
                      borderColor: colors.primaryOlive,
                    },
                  ]}
                >
                  <Text
                    style={[
                      TYPOGRAPHY.body,
                      TABULAR_NUMS_STYLE,
                      {
                        color: isSelected
                          ? colors.primaryOliveForeground
                          : inMonth
                            ? colors.foreground
                            : colors.muted,
                        opacity: inMonth || isSelected ? 1 : 0.45,
                        fontWeight: isSelected || isToday ? '600' : '400',
                      },
                    ]}
                  >
                    {d.getDate()}
                  </Text>
                  <View
                    style={[
                      styles.activityDot,
                      {
                        backgroundColor:
                          count > 0
                            ? isSelected
                              ? colors.primaryOliveForeground
                              : colors.clayAccent
                            : 'transparent',
                      },
                    ]}
                  />
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={{ gap: SPACING.xs }}>
          <SectionHeading
            title={formatFullDate(selectedDate)}
            rightSlot={
              <SecondaryButton
                label="Log date"
                leftIcon={<Plus size={14} color={colors.foreground} />}
                onPress={() =>
                  router.push({
                    pathname: '/activity/manual',
                    params: { prefillDate: selectedDate },
                  })
                }
                style={{ minHeight: 40, paddingHorizontal: 12, paddingVertical: 6 }}
              />
            }
          />

          {dayActivitiesQuery.isLoading ? (
            <LoadingSkeleton lines={2} />
          ) : dayActivitiesQuery.isError ? (
            <ErrorState
              message="Could not load entries for this date."
              onRetry={() => dayActivitiesQuery.refetch()}
            />
          ) : dayActivities.length === 0 ? (
            <EmptyState
              illustration="empty-journal"
              title="No entries on this day"
              description="Empty dates stay selectable so you can always review or log past work."
              actionLabel="Log work for this date"
              onAction={() =>
                router.push({
                  pathname: '/activity/manual',
                  params: { prefillDate: selectedDate },
                })
              }
            />
          ) : (
            <View>
              {dayActivities.map((act, idx) => (
                <ActivityRow
                  key={act.id}
                  activity={act}
                  showDivider={idx < dayActivities.length - 1}
                  onPress={() => router.push(`/activity/${act.id}`)}
                />
              ))}
            </View>
          )}
        </View>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: {
    gap: SPACING.lg,
  },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  calendarCard: {
    borderRadius: RADII.surface,
    borderWidth: 1,
    padding: SPACING.sm,
    gap: SPACING.xs,
  },
  weekHeader: {
    flexDirection: 'row',
    paddingVertical: SPACING.xs,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
  },
  dayCell: {
    width: '14.285%',
    minHeight: TOUCH_TARGET.minHeight,
    borderRadius: RADII.subtle,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  activityDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
});
