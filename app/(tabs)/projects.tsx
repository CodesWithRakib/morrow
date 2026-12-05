import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Plus, X } from 'lucide-react-native';
import React, { useCallback, useState } from 'react';
import {
  FlatList,
  Platform,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { IconButton, SecondaryButton } from '@/design-system/components/Buttons';
import {
  EmptyState,
  ErrorState,
  LoadingSkeleton,
} from '@/design-system/components/Feedback';
import { TextField } from '@/design-system/components/Inputs';
import { ProjectRow } from '@/design-system/components/Lists';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { CONTENT_MAX_WIDTH, RADII, SPACING } from '@/design-system/tokens/spacing';
import { TYPOGRAPHY } from '@/design-system/tokens/typography';
import type { ProjectStatus, ProjectWithStats } from '@/domain/entities';
import { useAuth } from '@/features/shared/useAuthAndSync';
import { projectRepository } from '@/infrastructure/sqlite/repositories/projectRepository';
import { useDebouncedValue } from '@/shared/hooks/useDebouncedValue';

export default function ProjectLibraryScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { user, triggerSync } = useAuth();

  const [statusFilter, setStatusFilter] = useState<ProjectStatus>('active');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 180);
  const [refreshing, setRefreshing] = useState(false);

  const projectsQuery = useQuery({
    queryKey: ['projects', user?.id, statusFilter, debouncedSearch],
    enabled: Boolean(user?.id),
    placeholderData: keepPreviousData,
    queryFn: () => projectRepository.listWithStats(user!.id, statusFilter, debouncedSearch),
  });

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await triggerSync();
      await projectsQuery.refetch();
    } finally {
      setRefreshing(false);
    }
  }, [triggerSync, projectsQuery]);

  const projects = projectsQuery.data ?? [];
  const keyExtractor = useCallback((item: ProjectWithStats) => item.id, []);
  const renderProject = useCallback(
    ({ item, index }: { item: ProjectWithStats; index: number }) => (
      <ProjectRow
        project={item}
        showDivider={index < projects.length - 1}
        onPress={() => router.push(`/project/${item.id}`)}
      />
    ),
    [projects.length, router]
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top }}>
      <View style={styles.centerWrap}>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={[TYPOGRAPHY.h1, { color: colors.foreground }]}>
            Projects
          </Text>
          <SecondaryButton
            label="New"
            leftIcon={<Plus size={16} color={colors.foreground} />}
            onPress={() => router.push('/project/form')}
            style={{ minHeight: 44, paddingHorizontal: 14, paddingVertical: 8 }}
          />
        </View>

        <View style={{ paddingHorizontal: SPACING.lg, gap: SPACING.sm, paddingBottom: SPACING.sm }}>
          <TextField
            placeholder="Search projects..."
            value={search}
            onChangeText={setSearch}
            rightElement={
              search ? (
                <IconButton
                  accessibilityLabel="Clear project search"
                  icon={<X size={18} color={colors.muted} />}
                  onPress={() => setSearch('')}
                />
              ) : null
            }
          />

          <View style={[styles.segmented, { backgroundColor: colors.secondarySurface }]}>
            {(['active', 'archived'] as const).map((tab) => {
              const selected = statusFilter === tab;
              return (
                <Pressable
                  key={tab}
                  onPress={() => setStatusFilter(tab)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected }}
                  style={[styles.segBtn, selected && { backgroundColor: colors.surface }]}
                >
                  <Text
                    style={[
                      TYPOGRAPHY.label,
                      {
                        color: selected ? colors.foreground : colors.muted,
                        fontWeight: '600',
                      },
                    ]}
                  >
                    {tab === 'active' ? 'Active' : 'Archived'}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {projectsQuery.isLoading ? (
          <View style={{ paddingHorizontal: SPACING.lg }}>
            <LoadingSkeleton lines={4} />
          </View>
        ) : projectsQuery.isError ? (
          <View style={{ paddingHorizontal: SPACING.lg }}>
            <ErrorState
              message="Could not load projects."
              onRetry={() => projectsQuery.refetch()}
            />
          </View>
        ) : (
          <FlatList
            data={projects}
            keyExtractor={keyExtractor}
            renderItem={renderProject}
            initialNumToRender={14}
            maxToRenderPerBatch={10}
            windowSize={5}
            removeClippedSubviews={Platform.OS === 'android'}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
            contentContainerStyle={{
              paddingHorizontal: SPACING.lg,
              paddingBottom: Math.max(insets.bottom, 16) + 156,
            }}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={colors.primaryOlive}
              />
            }
            ListEmptyComponent={
              <EmptyState
                illustration={search.trim() ? 'empty-search' : 'projects'}
                title={
                  search.trim()
                    ? 'No matching projects'
                    : statusFilter === 'archived'
                      ? 'No archived projects'
                      : 'No projects yet'
                }
                description={
                  search.trim()
                    ? 'Try clearing the search query or switching between Active and Archived.'
                    : statusFilter === 'archived'
                      ? 'Archived projects stay linked to all your historical work records.'
                      : 'Create a project to group client engagements, products, or focus areas.'
                }
                actionLabel={
                  search.trim()
                    ? 'Clear search'
                    : statusFilter === 'active'
                      ? 'Create project'
                      : undefined
                }
                onAction={
                  search.trim()
                    ? () => setSearch('')
                    : statusFilter === 'active'
                      ? () => router.push('/project/form')
                      : undefined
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.sm,
  },
  segmented: {
    flexDirection: 'row',
    borderRadius: RADII.pill,
    padding: 4,
    gap: 4,
  },
  segBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
