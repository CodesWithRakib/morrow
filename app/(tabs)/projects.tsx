import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Plus } from 'lucide-react-native';
import React, { useState } from 'react';
import { FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SecondaryButton } from '@/design-system/components/Buttons';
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
import type { ProjectStatus } from '@/domain/entities';
import { useAuth } from '@/features/shared/useAuthAndSync';
import { projectRepository } from '@/infrastructure/sqlite/repositories/projectRepository';

export default function ProjectLibraryScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const { user, triggerSync } = useAuth();

  const [statusFilter, setStatusFilter] = useState<ProjectStatus>('active');
  const [search, setSearch] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const projectsQuery = useQuery({
    queryKey: ['projects', user?.id, statusFilter, search],
    enabled: Boolean(user?.id),
    queryFn: () => projectRepository.listWithStats(user!.id, statusFilter, search),
  });

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      await triggerSync();
      await projectsQuery.refetch();
    } finally {
      setRefreshing(false);
    }
  };

  const projects = projectsQuery.data ?? [];

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas, paddingTop: insets.top }}>
      <View style={styles.centerWrap}>
        <View style={styles.header}>
          <Text style={[TYPOGRAPHY.h1, { color: colors.foreground }]}>Projects</Text>
          <SecondaryButton
            label="New"
            leftIcon={<Plus size={16} color={colors.foreground} />}
            onPress={() => router.push('/project/form')}
            style={{ minHeight: 40, paddingHorizontal: 14, paddingVertical: 8 }}
          />
        </View>

        <View style={{ paddingHorizontal: SPACING.lg, gap: SPACING.sm, paddingBottom: SPACING.sm }}>
          <TextField
            placeholder="Search projects..."
            value={search}
            onChangeText={setSearch}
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
            keyExtractor={(item) => item.id}
            contentContainerStyle={{
              paddingHorizontal: SPACING.lg,
              paddingBottom: Math.max(insets.bottom, 16) + 104,
            }}
            refreshControl={
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                tintColor={colors.primaryOlive}
              />
            }
            renderItem={({ item, index }) => (
              <ProjectRow
                project={item}
                showDivider={index < projects.length - 1}
                onPress={() => router.push(`/project/${item.id}`)}
              />
            )}
            ListEmptyComponent={
              <EmptyState
                illustration="projects"
                title={
                  statusFilter === 'archived'
                    ? 'No archived projects'
                    : 'No projects yet'
                }
                description={
                  statusFilter === 'archived'
                    ? 'Archived projects stay linked to all your historical work records.'
                    : 'Create a project to group client engagements, products, or focus areas.'
                }
                actionLabel={statusFilter === 'active' ? 'Create project' : undefined}
                onAction={
                  statusFilter === 'active'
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
    minHeight: 38,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
