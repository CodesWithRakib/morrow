import { keepPreviousData, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { X } from 'lucide-react-native';
import React, { useCallback, useMemo, useState } from 'react';
import {
  FlatList,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FilterChip, IconButton } from '@/design-system/components/Buttons';
import {
  EmptyState,
  ErrorState,
  LoadingSkeleton,
} from '@/design-system/components/Feedback';
import { TextField } from '@/design-system/components/Inputs';
import { ScreenHeader } from '@/design-system/components/Layout';
import { ActivityRow, ProjectRow } from '@/design-system/components/Lists';
import { SectionHeading } from '@/design-system/components/Typography';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { CONTENT_MAX_WIDTH, RADII, SPACING } from '@/design-system/tokens/spacing';
import { TYPOGRAPHY } from '@/design-system/tokens/typography';
import type {
  ActivityWithDetails,
  DailyNote,
  ProjectWithStats,
  SavedReport,
} from '@/domain/entities';
import { useAuth } from '@/features/shared/useAuthAndSync';
import { activityRepository } from '@/infrastructure/sqlite/repositories/activityRepository';
import {
  dailyNoteRepository,
  savedReportRepository,
  searchAndSyncRepository,
} from '@/infrastructure/sqlite/repositories/notesAndReportsRepository';
import { projectRepository } from '@/infrastructure/sqlite/repositories/projectRepository';
import { useDebouncedValue } from '@/shared/hooks/useDebouncedValue';

type SearchScope = 'all' | 'activities' | 'projects' | 'notes' | 'reports';

type SearchListItem =
  | { type: 'section'; key: string; title: string }
  | { type: 'activity'; key: string; item: ActivityWithDetails; isLast: boolean }
  | { type: 'project'; key: string; item: ProjectWithStats; isLast: boolean }
  | { type: 'note'; key: string; item: DailyNote }
  | { type: 'report'; key: string; item: SavedReport };

export default function GlobalSearchScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const { user } = useAuth();

  const [query, setQuery] = useState('');
  const debouncedQuery = useDebouncedValue(query, 180);
  const [scope, setScope] = useState<SearchScope>('all');

  const recentQuery = useQuery({
    queryKey: ['recentSearches', user?.id],
    enabled: Boolean(user?.id),
    queryFn: () => searchAndSyncRepository.getRecentSearches(user!.id),
  });

  const normalized = debouncedQuery.trim().toLowerCase();

  const searchQuery = useQuery({
    queryKey: ['globalSearch', user?.id, normalized],
    enabled: Boolean(user?.id) && normalized.length > 0,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const [activities, projects, notes, reports] = await Promise.all([
        activityRepository.listTimeline(user!.id, { search: normalized, limit: 100 }),
        projectRepository.listWithStats(user!.id, 'all', normalized),
        dailyNoteRepository.search(user!.id, normalized, 50),
        savedReportRepository.search(user!.id, normalized, 50),
      ]);
      return { activities, projects, notes, reports };
    },
  });

  const matches = useMemo(
    () =>
      searchQuery.data ?? {
        activities: [] as ActivityWithDetails[],
        projects: [] as ProjectWithStats[],
        notes: [] as DailyNote[],
        reports: [] as SavedReport[],
      },
    [searchQuery.data]
  );

  const recordSearch = useCallback(async () => {
    if (!user || !query.trim()) return;
    await searchAndSyncRepository.saveRecentSearch(user.id, query).catch(() => undefined);
    void queryClient.invalidateQueries({ queryKey: ['recentSearches'] });
  }, [user, query, queryClient]);

  const rows = useMemo<SearchListItem[]>(() => {
    if (!normalized) return [];
    const out: SearchListItem[] = [];

    if ((scope === 'all' || scope === 'activities') && matches.activities.length > 0) {
      out.push({
        type: 'section',
        key: 'sec-activities',
        title: `Activities (${matches.activities.length})`,
      });
      matches.activities.forEach((item, idx) => {
        out.push({
          type: 'activity',
          key: `act-${item.id}`,
          item,
          isLast: idx === matches.activities.length - 1,
        });
      });
    }

    if ((scope === 'all' || scope === 'projects') && matches.projects.length > 0) {
      out.push({
        type: 'section',
        key: 'sec-projects',
        title: `Projects (${matches.projects.length})`,
      });
      matches.projects.forEach((item, idx) => {
        out.push({
          type: 'project',
          key: `proj-${item.id}`,
          item,
          isLast: idx === matches.projects.length - 1,
        });
      });
    }

    if ((scope === 'all' || scope === 'notes') && matches.notes.length > 0) {
      out.push({
        type: 'section',
        key: 'sec-notes',
        title: `Reflections (${matches.notes.length})`,
      });
      matches.notes.forEach((item) => {
        out.push({ type: 'note', key: `note-${item.id}`, item });
      });
    }

    if ((scope === 'all' || scope === 'reports') && matches.reports.length > 0) {
      out.push({
        type: 'section',
        key: 'sec-reports',
        title: `Saved Reports (${matches.reports.length})`,
      });
      matches.reports.forEach((item) => {
        out.push({ type: 'report', key: `rep-${item.id}`, item });
      });
    }

    return out;
  }, [normalized, scope, matches]);

  const totalAcrossAllScopes =
    matches.activities.length +
    matches.projects.length +
    matches.notes.length +
    matches.reports.length;

  const keyExtractor = useCallback((item: SearchListItem) => item.key, []);

  const renderItem = useCallback(
    ({ item }: { item: SearchListItem }) => {
      if (item.type === 'section') {
        return <SectionHeading title={item.title} style={{ marginTop: SPACING.sm }} />;
      }
      if (item.type === 'activity') {
        return (
          <ActivityRow
            activity={item.item}
            highlightQuery={debouncedQuery}
            showDivider={!item.isLast}
            onPress={() => {
              void recordSearch();
              router.push(`/activity/${item.item.id}`);
            }}
          />
        );
      }
      if (item.type === 'project') {
        return (
          <ProjectRow
            project={item.item}
            showDivider={!item.isLast}
            onPress={() => {
              void recordSearch();
              router.push(`/project/${item.item.id}`);
            }}
          />
        );
      }
      if (item.type === 'note') {
        const preview =
          item.item.went_well || item.item.needs_attention || item.item.general_note;
        return (
          <Pressable
            onPress={() => {
              void recordSearch();
              router.push(`/reflection/${item.item.note_date}`);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Open reflection from ${item.item.note_date}`}
            style={({ pressed }) => [
              styles.card,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                opacity: pressed ? 0.78 : 1,
              },
            ]}
          >
            <Text style={[TYPOGRAPHY.body, { color: colors.foreground, fontWeight: '600' }]}>
              {item.item.note_date}
            </Text>
            <Text style={[TYPOGRAPHY.body, { color: colors.muted }]} numberOfLines={2}>
              {preview}
            </Text>
          </Pressable>
        );
      }
      return (
        <Pressable
          onPress={() => {
            void recordSearch();
            router.push({
              pathname: '/reports/editor',
              params: {
                id: item.item.id,
                reportType: item.item.report_type,
                title: item.item.title,
                startDate: item.item.start_date,
                endDate: item.item.end_date,
                generatedContent: item.item.edited_content,
              },
            });
          }}
          accessibilityRole="button"
          accessibilityLabel={`Open saved report ${item.item.title}`}
          style={({ pressed }) => [
            styles.card,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
              opacity: pressed ? 0.78 : 1,
            },
          ]}
        >
          <Text style={[TYPOGRAPHY.body, { color: colors.foreground, fontWeight: '600' }]}>
            {item.item.title}
          </Text>
          <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>
            {item.item.start_date} – {item.item.end_date}
          </Text>
        </Pressable>
      );
    },
    [colors.border, colors.foreground, colors.muted, colors.surface, debouncedQuery, recordSearch, router]
  );

  const scopeOptions: { key: SearchScope; label: string }[] = [
    { key: 'all', label: normalized ? `All (${totalAcrossAllScopes})` : 'All' },
    {
      key: 'activities',
      label: normalized ? `Activities (${matches.activities.length})` : 'Activities',
    },
    {
      key: 'projects',
      label: normalized ? `Projects (${matches.projects.length})` : 'Projects',
    },
    {
      key: 'notes',
      label: normalized ? `Reflections (${matches.notes.length})` : 'Reflections',
    },
    {
      key: 'reports',
      label: normalized ? `Reports (${matches.reports.length})` : 'Reports',
    },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top }}>
      <View style={styles.centerWrap}>
        <View style={{ paddingHorizontal: SPACING.lg }}>
          <ScreenHeader title="Search" />
        </View>

        <View style={styles.controlsWrap}>
          <TextField
            placeholder="Search activities, projects, notes, reports..."
            value={query}
            onChangeText={setQuery}
            onSubmitEditing={() => void recordSearch()}
            autoFocus
            returnKeyType="search"
            rightElement={
              query ? (
                <IconButton
                  accessibilityLabel="Clear search"
                  icon={<X size={18} color={colors.muted} />}
                  onPress={() => setQuery('')}
                />
              ) : null
            }
          />

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipRow}
          >
            {scopeOptions.map((opt) => (
              <FilterChip
                key={opt.key}
                label={opt.label}
                selected={scope === opt.key}
                onPress={() => setScope(opt.key)}
              />
            ))}
          </ScrollView>
        </View>

        {!normalized ? (
          <View style={styles.bodyPad}>
            {(recentQuery.data?.length ?? 0) > 0 ? (
              <View style={{ gap: SPACING.sm }}>
                <SectionHeading
                  title="Recent Searches"
                  rightSlot={
                    <Pressable
                      onPress={async () => {
                        if (!user) return;
                        await searchAndSyncRepository.clearRecentSearches(user.id);
                        void queryClient.invalidateQueries({ queryKey: ['recentSearches'] });
                      }}
                      accessibilityRole="button"
                      accessibilityLabel="Clear recent searches"
                      style={styles.clearBtn}
                    >
                      <Text style={[TYPOGRAPHY.label, { color: colors.primaryOlive, fontWeight: '600' }]}>
                        Clear
                      </Text>
                    </Pressable>
                  }
                />
                <View style={styles.recentWrap}>
                  {recentQuery.data!.map((term) => (
                    <FilterChip
                      key={term}
                      label={term}
                      selected={false}
                      onPress={() => setQuery(term)}
                    />
                  ))}
                </View>
              </View>
            ) : (
              <EmptyState
                illustration="empty-search"
                title="Search your work memory"
                description="Find past activities, project records, reflections, and saved reports."
              />
            )}
          </View>
        ) : searchQuery.isLoading ? (
          <View style={styles.bodyPad}>
            <LoadingSkeleton lines={4} />
          </View>
        ) : searchQuery.isError ? (
          <View style={styles.bodyPad}>
            <ErrorState
              message="Could not search your work ledger."
              onRetry={() => searchQuery.refetch()}
            />
          </View>
        ) : (
          <FlatList
            data={rows}
            keyExtractor={keyExtractor}
            renderItem={renderItem}
            initialNumToRender={16}
            maxToRenderPerBatch={12}
            windowSize={6}
            removeClippedSubviews={Platform.OS === 'android'}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={[
              styles.bodyPad,
              { paddingBottom: Math.max(insets.bottom, 16) + SPACING['2xl'] },
            ]}
            ListEmptyComponent={
              <EmptyState
                illustration="empty-search"
                title="No matches found"
                description={
                  scope !== 'all' && totalAcrossAllScopes > 0
                    ? `No matches in this filter (${totalAcrossAllScopes} found across other tabs).`
                    : `Nothing in your personal ledger matched "${query.trim()}".`
                }
                actionLabel={scope !== 'all' && totalAcrossAllScopes > 0 ? 'Show all results' : undefined}
                onAction={
                  scope !== 'all' && totalAcrossAllScopes > 0 ? () => setScope('all') : undefined
                }
              />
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
  controlsWrap: {
    paddingHorizontal: SPACING.lg,
    gap: SPACING.sm,
    paddingBottom: SPACING.sm,
  },
  bodyPad: {
    paddingHorizontal: SPACING.lg,
    gap: SPACING.sm,
  },
  chipRow: { gap: SPACING.sm },
  recentWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  clearBtn: {
    minHeight: 44,
    minWidth: 44,
    justifyContent: 'center',
    alignItems: 'flex-end',
    paddingHorizontal: SPACING.xs,
  },
  card: {
    borderRadius: RADII.input,
    borderWidth: 1,
    padding: SPACING.md,
    gap: 4,
    marginBottom: SPACING.xs,
  },
});
