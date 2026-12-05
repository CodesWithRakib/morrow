import { useQuery, useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import { useRouter } from 'expo-router';
import {
  Bell,
  ChevronRight,
  Download,
  LogOut,
  Palette,
  RefreshCw,
  Trash2,
} from 'lucide-react-native';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { FilterChip, PrimaryButton, SecondaryButton } from '@/design-system/components/Buttons';
import { ConfirmDialog, SyncIndicator } from '@/design-system/components/Feedback';
import { TextField } from '@/design-system/components/Inputs';
import { ScreenContainer, ScreenHeader } from '@/design-system/components/Layout';
import { SectionHeading } from '@/design-system/components/Typography';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { RADII, SPACING, TOUCH_TARGET } from '@/design-system/tokens/spacing';
import { TYPOGRAPHY } from '@/design-system/tokens/typography';
import { signupSchema } from '@/domain/schemas';
import { useAuth } from '@/features/shared/useAuthAndSync';
import { useUiStore } from '@/features/shared/uiStore';
import { authService } from '@/infrastructure/auth/authSession';
import { exportAndShareUserData } from '@/infrastructure/export/dataExporter';
import { searchAndSyncRepository } from '@/infrastructure/sqlite/repositories/notesAndReportsRepository';
import { profileRepository } from '@/infrastructure/sqlite/repositories/profileRepository';
import { syncEngine } from '@/infrastructure/sync/syncEngine';
import {
  detectDeviceUses24Hour,
  type TimeFormatPreference,
} from '@/shared/utils/dates';

function SettingsRow({
  icon,
  title,
  subtitle,
  onPress,
  destructive,
  busy,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle?: string;
  onPress: () => void;
  destructive?: boolean;
  busy?: boolean;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={subtitle ? `${title}. ${subtitle}` : title}
      accessibilityState={{ busy: Boolean(busy), disabled: Boolean(busy) }}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          opacity: busy ? 0.65 : pressed ? 0.78 : 1,
        },
      ]}
    >
      {icon}
      <View style={{ flex: 1, gap: 2 }}>
        <Text
          style={[
            TYPOGRAPHY.body,
            {
              color: destructive ? colors.danger : colors.foreground,
              fontWeight: '600',
            },
          ]}
        >
          {title}
        </Text>
        {subtitle ? (
          <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>{subtitle}</Text>
        ) : null}
      </View>
      <ChevronRight size={18} color={colors.muted} />
    </Pressable>
  );
}

export default function ProfileSettingsScreen() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { colors } = useTheme();
  const {
    user,
    profile,
    syncStatus,
    pendingOutboxCount,
    triggerSync,
    signOut,
  } = useAuth();
  const showToast = useUiStore((s) => s.showToast);
  const timeFormat = useUiStore((s) => s.timeFormatPreference);
  const setTimeFormat = useUiStore((s) => s.setTimeFormatPreference);

  const [editingName, setEditingName] = useState(false);
  const [nameInput, setNameInput] = useState(profile?.display_name ?? '');
  const [nameError, setNameError] = useState<string | undefined>();
  const [exporting, setExporting] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [signOutConfirmOpen, setSignOutConfirmOpen] = useState(false);

  const conflictsQuery = useQuery({
    queryKey: ['syncConflicts', user?.id],
    enabled: Boolean(user?.id),
    queryFn: () => searchAndSyncRepository.listConflicts(user!.id),
  });

  const handleSaveName = async () => {
    if (!user) return;
    const parsed = signupSchema.shape.displayName.safeParse(nameInput);
    if (!parsed.success) {
      setNameError(parsed.error.issues[0]?.message ?? 'Enter a valid name (2–80 chars).');
      return;
    }
    setNameError(undefined);
    try {
      await profileRepository.updateProfile(user.id, {
        display_name: parsed.data,
      });
      await queryClient.invalidateQueries({ queryKey: ['profile', user.id] });
      setEditingName(false);
      void triggerSync();
      showToast({ message: 'Display name updated.', tone: 'success' });
    } catch (e) {
      setNameError(e instanceof Error ? e.message : 'Unable to update display name.');
    }
  };

  const handleUpdateTarget = async (minutes: number | null) => {
    if (!user) return;
    try {
      await profileRepository.updateProfile(user.id, {
        daily_target_minutes: minutes,
      });
      await queryClient.invalidateQueries({ queryKey: ['profile', user.id] });
      void triggerSync();
    } catch (e) {
      showToast({
        message: e instanceof Error ? e.message : 'Unable to update daily target.',
        tone: 'danger',
      });
    }
  };

  const performSignOut = async () => {
    setSignOutConfirmOpen(false);
    await signOut();
    router.replace('/(onboarding)/welcome');
  };

  const handleExport = async () => {
    if (!user) return;
    setExporting(true);
    try {
      await exportAndShareUserData(user.id);
      showToast({ message: 'Data exported as JSON.', tone: 'success' });
    } catch (e) {
      showToast({
        message: e instanceof Error ? e.message : 'Export failed.',
        tone: 'danger',
      });
    } finally {
      setExporting(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (!user || deleteConfirmText.trim().toUpperCase() !== 'DELETE') return;
    setDeleting(true);
    try {
      await authService.deleteAccount(user.id);
      setDeleteDialogOpen(false);
      await signOut();
      router.replace('/(onboarding)/welcome');
    } catch (e) {
      showToast({
        message: e instanceof Error ? e.message : 'Account deletion failed.',
        tone: 'danger',
      });
    } finally {
      setDeleting(false);
    }
  };

  const conflicts = conflictsQuery.data ?? [];

  return (
    <ScreenContainer>
      <ScreenHeader title="Profile & Settings" />

      <View style={styles.content}>
        {/* Account Card */}
        <View
          style={[
            styles.accountCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.accountTop}>
            <View style={[styles.avatar, { backgroundColor: colors.primaryOlive }]}>
              <Text style={[TYPOGRAPHY.h2, { color: colors.primaryOliveForeground }]}>
                {(profile?.display_name ?? user?.displayName ?? 'M').slice(0, 1).toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={[TYPOGRAPHY.h3, { color: colors.foreground }]}>
                {profile?.display_name ?? user?.displayName ?? 'Morrow User'}
              </Text>
              <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>
                {profile?.email ?? user?.email}
              </Text>
            </View>
            <SyncIndicator status={syncStatus} pendingCount={pendingOutboxCount} />
          </View>

          {editingName ? (
            <View style={{ gap: SPACING.sm }}>
              <TextField
                label="Display name"
                value={nameInput}
                onChangeText={(txt) => {
                  setNameError(undefined);
                  setNameInput(txt);
                }}
                error={nameError}
              />
              <View style={styles.rowGap}>
                <SecondaryButton
                  label="Cancel"
                  onPress={() => {
                    setNameError(undefined);
                    setEditingName(false);
                  }}
                  style={{ flex: 1 }}
                />
                <PrimaryButton label="Save" onPress={handleSaveName} style={{ flex: 1 }} />
              </View>
            </View>
          ) : (
            <SecondaryButton
              label="Edit display name"
              onPress={() => {
                setNameError(undefined);
                setNameInput(profile?.display_name ?? '');
                setEditingName(true);
              }}
            />
          )}

          <View style={{ gap: SPACING.xs }}>
            <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>Daily target</Text>
            <View style={styles.chipWrap}>
              {[
                { label: 'Off', val: null },
                { label: '4h', val: 240 },
                { label: '6h', val: 360 },
                { label: '8h', val: 480 },
              ].map((opt) => (
                <FilterChip
                  key={opt.label}
                  label={opt.label}
                  selected={(profile?.daily_target_minutes ?? null) === opt.val}
                  onPress={() => handleUpdateTarget(opt.val)}
                />
              ))}
            </View>
          </View>
        </View>

        {/* Sync Conflicts if any */}
        {conflicts.length > 0 ? (
          <View style={{ gap: SPACING.sm }}>
            <SectionHeading title={`Sync Conflicts (${conflicts.length})`} />
            {conflicts.map((c) => (
              <View
                key={c.id}
                style={[
                  styles.conflictCard,
                  { backgroundColor: colors.surface, borderColor: colors.warning },
                ]}
              >
                <Text style={[TYPOGRAPHY.body, { color: colors.foreground, fontWeight: '600' }]}>
                  {c.entity_type} update collision
                </Text>
                <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>
                  Both this device and another session edited this record. Choose which version to keep:
                </Text>
                <View style={styles.rowGap}>
                  <SecondaryButton
                    label="Use server"
                    onPress={async () => {
                      if (!user) return;
                      await syncEngine.resolveConflict(user.id, c, 'use_server');
                      conflictsQuery.refetch();
                      queryClient.invalidateQueries();
                    }}
                    style={{ flex: 1 }}
                  />
                  <PrimaryButton
                    label="Keep mine"
                    onPress={async () => {
                      if (!user) return;
                      await syncEngine.resolveConflict(user.id, c, 'keep_local');
                      conflictsQuery.refetch();
                      triggerSync();
                    }}
                    style={{ flex: 1 }}
                  />
                </View>
              </View>
            ))}
          </View>
        ) : null}

        <SectionHeading title="Preferences" />
        <SettingsRow
          icon={<Palette size={20} color={colors.primaryOlive} />}
          title="Appearance"
          subtitle={`Theme: ${profile?.theme_preference ?? 'system'}`}
          onPress={() => router.push('/settings/appearance')}
        />
        <SettingsRow
          icon={<Bell size={20} color={colors.clayAccent} />}
          title="Notifications"
          subtitle="Android tray reminders, test delivery & quiet hours"
          onPress={() => router.push('/settings/notifications')}
        />
        <View
          style={[
            styles.accountCard,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={{ gap: 2 }}>
            <Text style={[TYPOGRAPHY.body, { color: colors.foreground, fontWeight: '600' }]}>
              Time display format
            </Text>
            <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>
              Applies across activity timestamps, reminders & time pickers
            </Text>
          </View>
          <View style={styles.chipWrap}>
            {(
              [
                { label: `System (${detectDeviceUses24Hour() ? '24h' : '12h'})`, val: 'system' },
                { label: '12-hour (AM/PM)', val: '12h' },
                { label: '24-hour', val: '24h' },
              ] as { label: string; val: TimeFormatPreference }[]
            ).map((opt) => (
              <FilterChip
                key={opt.val}
                label={opt.label}
                selected={timeFormat === opt.val}
                onPress={() => setTimeFormat(opt.val)}
              />
            ))}
          </View>
        </View>

        <SectionHeading title="Data & Privacy" />
        <SettingsRow
          icon={<RefreshCw size={20} color={colors.info} />}
          title="Sync now"
          subtitle={
            pendingOutboxCount > 0
              ? `${pendingOutboxCount} pending local changes`
              : 'All local records up to date'
          }
          onPress={async () => {
            const res = await triggerSync();
            showToast({
              message:
                res?.status === 'synced'
                  ? 'Sync complete.'
                  : res?.status === 'offline'
                    ? 'Offline — changes safely queued.'
                    : 'Local storage verified.',
              tone: 'default',
            });
          }}
        />
        <SettingsRow
          icon={<Download size={20} color={colors.primaryOlive} />}
          title={exporting ? 'Preparing JSON export...' : 'Export all data (JSON)'}
          subtitle="Download a complete portable backup of your work ledger"
          busy={exporting}
          onPress={handleExport}
        />
        <SettingsRow
          icon={<Trash2 size={20} color={colors.danger} />}
          title="Delete account"
          subtitle="Permanently remove cloud and local records"
          destructive
          onPress={() => setDeleteDialogOpen(true)}
        />

        {deleteDialogOpen ? (
          <View
            style={[
              styles.deleteBox,
              { backgroundColor: colors.surface, borderColor: colors.danger },
            ]}
          >
            <Text style={[TYPOGRAPHY.h3, { color: colors.danger }]}>
              Confirm Account Deletion
            </Text>
            <Text style={[TYPOGRAPHY.body, { color: colors.muted }]}>
              This permanently deletes your profile, projects, activities, time sessions, reflections, and reports. Type DELETE to confirm.
            </Text>
            <TextField
              placeholder="Type DELETE"
              value={deleteConfirmText}
              onChangeText={setDeleteConfirmText}
              autoCapitalize="characters"
            />
            <View style={styles.rowGap}>
              <SecondaryButton
                label="Cancel"
                onPress={() => {
                  setDeleteDialogOpen(false);
                  setDeleteConfirmText('');
                }}
                style={{ flex: 1 }}
              />
              <PrimaryButton
                label="Delete forever"
                tone="danger"
                loading={deleting}
                disabled={deleteConfirmText.trim().toUpperCase() !== 'DELETE'}
                onPress={handleDeleteAccount}
                style={{ flex: 1 }}
              />
            </View>
          </View>
        ) : null}

        <SectionHeading title="About Morrow" />
        <View
          style={[
            styles.aboutBox,
            { backgroundColor: colors.secondarySurface, borderColor: colors.border },
          ]}
        >
          <Text style={[TYPOGRAPHY.body, { color: colors.foreground, fontWeight: '600' }]}>
            Morrow · Your work, remembered.
          </Text>
          <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>
            Version {Constants.expoConfig?.version ?? '1.0.0'} · Offline-first personal work memory
          </Text>
        </View>

        <SecondaryButton
          label="Sign out"
          leftIcon={<LogOut size={16} color={colors.foreground} />}
          onPress={() => {
            if (pendingOutboxCount > 0) {
              setSignOutConfirmOpen(true);
            } else {
              void performSignOut();
            }
          }}
        />
      </View>

      <ConfirmDialog
        visible={signOutConfirmOpen}
        title="Unsynced local changes"
        message={`You still have ${pendingOutboxCount} pending local ${pendingOutboxCount === 1 ? 'change' : 'changes'} waiting to sync. Signing out now keeps data on the server only up to your last sync.`}
        confirmLabel="Sign out anyway"
        destructive
        onCancel={() => setSignOutConfirmOpen(false)}
        onConfirm={() => void performSignOut()}
      />
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { gap: SPACING.md },
  accountCard: {
    borderRadius: RADII.surface,
    borderWidth: 1,
    padding: SPACING.base,
    gap: SPACING.md,
  },
  accountTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SPACING.sm,
  },
  row: {
    minHeight: TOUCH_TARGET.minHeight + 12,
    borderRadius: RADII.input,
    borderWidth: 1,
    paddingHorizontal: SPACING.base,
    paddingVertical: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
  },
  rowGap: {
    flexDirection: 'row',
    gap: SPACING.md,
  },
  conflictCard: {
    borderRadius: RADII.surface,
    borderWidth: 1,
    padding: SPACING.base,
    gap: SPACING.sm,
  },
  deleteBox: {
    borderRadius: RADII.surface,
    borderWidth: 1.5,
    padding: SPACING.base,
    gap: SPACING.md,
  },
  aboutBox: {
    borderRadius: RADII.input,
    borderWidth: 1,
    padding: SPACING.base,
    gap: 4,
  },
});
