import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { X } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { FilterChip, IconButton } from '@/design-system/components/Buttons';
import { EmptyState } from '@/design-system/components/Feedback';
import { TextField } from '@/design-system/components/Inputs';
import { ScreenContainer, ScreenHeader } from '@/design-system/components/Layout';
import { ActivityRow, ProjectRow } from '@/design-system/components/Lists';
import { SectionHeading } from '@/design-system/components/Typography';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { RADII, SPACING } from '@/design-system/tokens/spacing';
import { TYPOGRAPHY } from '@/design-system/tokens/typography';
import { useAuth } from '@/features/shared/useAuthAndSync';
import { activityRepository } from '@/infrastructure/sqlite/repositories/activityRepository';
import {
  dailyNoteRepository,
  savedReportRepository,
  searchAndSyncRepository,
} from '@/infrastructure/sqlite/repositories/notesAndReportsRepository';
import { projectRepository } from '@/infrastructure/sqlite/repositories/projectRepository';

type SearchScope = 'all' | 'activities' | 'projects' | 'notes' | 'reports';

export default function GlobalSearchScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const { user } = useAuth();

  const [query, setQuery] = useState('');
  const [scope, setScope] = useState<SearchScope>('all');

  const recentQuery = useQuery({
    queryKey: ['recentSearches', user?.id],
    enabled: Boolean(user?.id),
    queryFn: () => searchAndSyncRepository.getRecentSearches(user!.id),
  });

  const dataQuery = useQuery({
    queryKey: ['globalSearchSource', user?.id],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const [activities, projects, notes, reports] = await Promise.all([
        activityRepository.listTimeline(user!.id, { limit: 200 }),
        projectRepository.listWithStats(user!.id, 'all'),
        dailyNoteRepository.listAll(user!.id),
        savedReportRepository.listAll(user!.id),
      ]);
      return { activities, projects, notes, reports };
    },
  });

  const normalized = query.trim().toLowerCase();

  const matches = useMemo(() => {
    if (!normalized || !dataQuery.data) {
      return { activities: [], projects: [], notes: [], reports: [] };
    }
    return {
      activities: dataQuery.data.activities.filter(
        (a) =>
          a.title.toLowerCase().includes(normalized) ||
          a.description.toLowerCase().includes(normalized)
      ),
      projects: dataQuery.data.projects.filter(
        (p) =>
          p.name.toLowerCase().includes(normalized) ||
          p.description.toLowerCase().includes(normalized)
      ),
      notes: dataQuery.data.notes.filter(
        (n) =>
          n.went_well.toLowerCase().includes(normalized) ||
          n.needs_attention.toLowerCase().includes(normalized) ||
          n.general_note.toLowerCase().includes(normalized)
      ),
      reports: dataQuery.data.reports.filter(
        (r) =>
          r.title.toLowerCase().includes(normalized) ||
          r.edited_content.toLowerCase().includes(normalized)
      ),
    };
  }, [normalized, dataQuery.data]);

  const recordSearch = async () => {
    if (!user || !query.trim()) return;
    await searchAndSyncRepository.saveRecentSearch(user.id, query);
    queryClient.invalidateQueries({ queryKey: ['recentSearches'] });
  };

  const totalResults =
    (scope === 'all' || scope === 'activities' ? matches.activities.length : 0) +
    (scope === 'all' || scope === 'projects' ? matches.projects.length : 0) +
    (scope === 'all' || scope === 'notes' ? matches.notes.length : 0) +
    (scope === 'all' || scope === 'reports' ? matches.reports.length : 0);

  return (
    <ScreenContainer keyboardAware>
      <ScreenHeader title="Search" />

      <View style={styles.content}>
        <TextField
          placeholder="Search activities, projects, notes, reports..."
          value={query}
          onChangeText={setQuery}
          onSubmitEditing={recordSearch}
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

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
          {(
            [
              ['all', 'All'],
              ['activities', 'Activities'],
              ['projects', 'Projects'],
              ['notes', 'Reflections'],
              ['reports', 'Reports'],
            ] as const
          ).map(([key, label]) => (
            <FilterChip
              key={key}
              label={label}
              selected={scope === key}
              onPress={() => setScope(key)}
            />
          ))}
        </ScrollView>

        {!normalized ? (
          (recentQuery.data?.length ?? 0) > 0 ? (
            <View style={{ gap: SPACING.sm }}>
              <SectionHeading
                title="Recent Searches"
                rightSlot={
                  <Text
                    onPress={async () => {
                      if (!user) return;
                      await searchAndSyncRepository.clearRecentSearches(user.id);
                      queryClient.invalidateQueries({ queryKey: ['recentSearches'] });
                    }}
                    style={[TYPOGRAPHY.label, { color: colors.primaryOlive }]}
                  >
                    Clear
                  </Text>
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
          )
        ) : totalResults === 0 ? (
          <EmptyState
            illustration="empty-search"
            title="No matches found"
            description={`Nothing in your personal ledger matched "${query.trim()}".`}
          />
        ) : (
          <View style={{ gap: SPACING.lg }}>
            {(scope === 'all' || scope === 'activities') && matches.activities.length > 0 ? (
              <View>
                <SectionHeading title={`Activities (${matches.activities.length})`} />
                {matches.activities.map((a, idx) => (
                  <ActivityRow
                    key={a.id}
                    activity={a}
                    highlightQuery={query}
                    showDivider={idx < matches.activities.length - 1}
                    onPress={() => {
                      recordSearch();
                      router.push(`/activity/${a.id}`);
                    }}
                  />
                ))}
              </View>
            ) : null}

            {(scope === 'all' || scope === 'projects') && matches.projects.length > 0 ? (
              <View>
                <SectionHeading title={`Projects (${matches.projects.length})`} />
                {matches.projects.map((p, idx) => (
                  <ProjectRow
                    key={p.id}
                    project={p}
                    showDivider={idx < matches.projects.length - 1}
                    onPress={() => {
                      recordSearch();
                      router.push(`/project/${p.id}`);
                    }}
                  />
                ))}
              </View>
            ) : null}

            {(scope === 'all' || scope === 'notes') && matches.notes.length > 0 ? (
              <View style={{ gap: SPACING.sm }}>
                <SectionHeading title={`Reflections (${matches.notes.length})`} />
                {matches.notes.map((n) => (
                  <View
                    key={n.id}
                    style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
                  >
                    <Text
                      onPress={() => router.push(`/reflection/${n.note_date}`)}
                      style={[TYPOGRAPHY.body, { color: colors.foreground, fontWeight: '600' }]}
                    >
                      {n.note_date}
                    </Text>
                    <Text style={[TYPOGRAPHY.body, { color: colors.muted }]} numberOfLines={2}>
                      {n.went_well || n.needs_attention || n.general_note}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}

            {(scope === 'all' || scope === 'reports') && matches.reports.length > 0 ? (
              <View style={{ gap: SPACING.sm }}>
                <SectionHeading title={`Saved Reports (${matches.reports.length})`} />
                {matches.reports.map((r) => (
                  <View
                    key={r.id}
                    style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}
                  >
                    <Text
                      onPress={() =>
                        router.push({
                          pathname: '/reports/editor',
                          params: {
                            id: r.id,
                            reportType: r.report_type,
                            title: r.title,
                            startDate: r.start_date,
                            endDate: r.end_date,
                            generatedContent: r.edited_content,
                          },
                        })
                      }
                      style={[TYPOGRAPHY.body, { color: colors.foreground, fontWeight: '600' }]}
                    >
                      {r.title}
                    </Text>
                    <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>
                      {r.start_date} – {r.end_date}
                    </Text>
                  </View>
                ))}
              </View>
            ) : null}
          </View>
        )}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { gap: SPACING.base },
  chipRow: { gap: SPACING.sm },
  recentWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  card: {
    borderRadius: RADII.input,
    borderWidth: 1,
    padding: SPACING.md,
    gap: 4,
  },
});
