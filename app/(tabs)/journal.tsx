import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { ArrowDownUp, CalendarDays, Search } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  FlatList,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  FilterChip,
  IconButton,
  SecondaryButton,
} from '@/design-system/components/Buttons';
import {
  EmptyState,
  ErrorState,
  LoadingSkeleton,
} from '@/design-system/components/Feedback';
import { TextField } from '@/design-system/components/Inputs';
import { ActivityRow, DateHeader } from '@/design-system/components/Lists';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { resolveProjectColor } from '@/design-system/tokens/colors';
import { CONTENT_MAX_WIDTH, SPACING } from '@/design-system/tokens/spacing';
import { TYPOGRAPHY } from '@/design-system/tokens/typography';
import type { ActivityWithDetails } from '@/domain/entities';
import { calculateNonOverlappingTrackedSeconds } from '@/domain/services/intervals';
import { useAuth } from '@/features/shared/useAuthAndSync';
import { useUiStore } from '@/features/shared/uiStore';
import { activityRepository } from '@/infrastructure/sqlite/repositories/activityRepository';
import { projectRepository } from '@/infrastructure/sqlite/repositories/projectRepository';
import { toLocalDateString } from '@/shared/utils/dates';

type TimelineRow =
  | { type: 'header'; date: string; totalSeconds: number; key: string }
  | { type: 'item'; activity: ActivityWithDetails; isLastInGroup: boolean; key: string };

export default function JournalTimelineScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const { user, triggerSync } = useAuth();
  const openCaptureSheet = useUiStore((s) => s.openCaptureSheet);

  const [search, setSearch] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [sort, setSort] = useState<'newest' | 'oldest'>('newest');
  const [limit, setLimit] = useState(30);
  const [refreshing, setRefreshing] = useState(false);

  const projectsQuery = useQuery({
    queryKey: ['projects', user?.id, 'all'],
    enabled: Boolean(user?.id),
    queryFn: () => projectRepository.listAll(user!.id),
  });

  const timelineQuery = useQuery({
    queryKey: ['activities', 'timeline', user?.id, search, selectedProjectId, sort, limit],
    enabled: Boolean(user?.id),
    queryFn: () =>
      activityRepository.listTimeline(user!.id, {
        search,
        projectId: selectedProjectId,
        sort,
        limit,
        offset: 0,
      }),
  });

  const rows = useMemo<TimelineRow[]>(() => {
    const items = timelineQuery.data ?? [];
    const groups = new Map<string, ActivityWithDetails[]>();
    for (const item of items) {
      const list = groups.get(item.activity_date) ?? [];
      list.push(item);
      groups.set(item.activity_date, list);
    }

    const out: TimelineRow[] = [];
    for (const [date, groupItems] of groups.entries()) {
      const groupSessions = groupItems.flatMap((a) => a.sessions);
      const totalSeconds = calculateNonOverlappingTrackedSeconds(groupSessions).totalSeconds;
      out.push({ type: 'header', date, totalSeconds, key: `h-${date}` });
      groupItems.forEach((act, idx) => {
        out.push({
          type: 'item',
          activity: act,
          isLastInGroup: idx === groupItems.length - 1,
          key: act.id,
        });
      });
    }
    return out;
  }, [timelineQuery.data]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await triggerSync();
      await timelineQuery.refetch();
    } finally {
      setRefreshing(false);
    }
  };

  const todayStr = toLocalDateString();
  const hasFilters = Boolean(search.trim() || selectedProjectId);

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top }}>
      <View style={styles.centerWrap}>
        <View style={styles.headerBar}>
          <Text style={[TYPOGRAPHY.h1, { color: colors.foreground }]}>Journal</Text>
          <View style={styles.headerActions}>
            <IconButton
              accessibilityLabel={`Sort order: ${sort}`}
              variant="surface"
              icon={<ArrowDownUp size={19} color={colors.foreground} />}
              onPress={() => setSort((s) => (s === 'newest' ? 'oldest' : 'newest'))}
            />
            <IconButton
              accessibilityLabel="Open calendar view"
              variant="surface"
              icon={<CalendarDays size={20} color={colors.foreground} />}
              onPress={() => router.push('/journal/calendar')}
            />
            <IconButton
              accessibilityLabel="Open global search"
              variant="surface"
              icon={<Search size={20} color={colors.foreground} />}
              onPress={() => router.push('/search')}
            />
          </View>
        </View>

        <View style={{ paddingHorizontal: SPACING.lg, gap: SPACING.sm, paddingBottom: SPACING.sm }}>
          <TextField
            placeholder="Filter journal entries..."
            value={search}
            onChangeText={setSearch}
            returnKeyType="search"
          />

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterRow}
          >
            <FilterChip
              label="All projects"
              selected={selectedProjectId === null}
              onPress={() => setSelectedProjectId(null)}
            />
            {(projectsQuery.data ?? []).map((p) => (
              <FilterChip
                key={p.id}
                label={p.name}
                selected={selectedProjectId === p.id}
                dotColor={resolveProjectColor(p.color, isDark)}
                onPress={() =>
                  setSelectedProjectId((cur) => (cur === p.id ? null : p.id))
                }
              />
            ))}
          </ScrollView>
        </View>

        {timelineQuery.isLoading ? (
          <View style={{ paddingHorizontal: SPACING.lg }}>
            <LoadingSkeleton lines={5} />
          </View>
        ) : timelineQuery.isError ? (
          <View style={{ paddingHorizontal: SPACING.lg }}>
            <ErrorState
              message="Unable to read your journal entries."
              onRetry={() => timelineQuery.refetch()}
            />
          </View>
        ) : (
          <FlatList
            data={rows}
            keyExtractor={(item) => item.key}
            contentContainerStyle={[
              styles.listContent,
              { paddingBottom: Math.max(insets.bottom, 16) + 104 },
            ]}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={colors.primaryOlive}
              />
            }
            renderItem={({ item }) =>
              item.type === 'header' ? (
                <DateHeader
                  date={item.date}
                  totalSeconds={item.totalSeconds}
                  todayStr={todayStr}
                />
              ) : (
                <ActivityRow
                  activity={item.activity}
                  showDivider={!item.isLastInGroup}
                  highlightQuery={search}
                  onPress={() => router.push(`/activity/${item.activity.id}`)}
                />
              )
            }
            ListEmptyComponent={
              <EmptyState
                illustration={hasFilters ? 'empty-search' : 'empty-journal'}
                title={hasFilters ? 'No matching entries' : 'Your journal is ready'}
                description={
                  hasFilters
                    ? 'Try clearing filters or searching a different keyword.'
                    : 'Captured notes, timers, and manual logs appear here grouped by day.'
                }
                actionLabel={hasFilters ? 'Clear filters' : 'Capture a moment'}
                onAction={() => {
                  if (hasFilters) {
                    setSearch('');
                    setSelectedProjectId(null);
                  } else {
                    openCaptureSheet('quick_note');
                  }
                }}
              />
            }
            ListFooterComponent={
              (timelineQuery.data?.length ?? 0) >= limit ? (
                <SecondaryButton
                  label="Load earlier entries"
                  onPress={() => setLimit((l) => l + 30)}
                  style={{ marginTop: SPACING.lg }}
                />
              ) : undefined
            }
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  centerWrap: {
    flex: 1,
    width: '100%',
    maxWidth: CONTENT_MAX_WIDTH,
    alignSelf: 'center',
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
  },
  headerActions: {
    flexDirection: 'row',
    gap: SPACING.xs,
  },
  filterRow: {
    gap: SPACING.sm,
  },
  listContent: {
    paddingHorizontal: SPACING.lg,
  },
});
