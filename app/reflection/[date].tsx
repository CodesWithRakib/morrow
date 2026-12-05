import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { AlertCircle, Check } from 'lucide-react-native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { ErrorState, LoadingSkeleton } from '@/design-system/components/Feedback';
import { TextArea } from '@/design-system/components/Inputs';
import { ScreenContainer, ScreenHeader } from '@/design-system/components/Layout';
import { EditorialTitle } from '@/design-system/components/Typography';
import { useTheme } from '@/design-system/theme/ThemeProvider';
import { SPACING } from '@/design-system/tokens/spacing';
import { TYPOGRAPHY } from '@/design-system/tokens/typography';
import type { DailyNote } from '@/domain/entities';
import { useAuth } from '@/features/shared/useAuthAndSync';
import { dailyNoteRepository } from '@/infrastructure/sqlite/repositories/notesAndReportsRepository';
import { formatFullDate, toLocalDateString } from '@/shared/utils/dates';

function ReflectionEditorForm({
  userId,
  noteDate,
  initialNote,
  onSaved,
}: {
  userId: string;
  noteDate: string;
  initialNote: DailyNote | null;
  onSaved: () => void;
}) {
  const { colors } = useTheme();
  const [wentWell, setWentWell] = useState(initialNote?.went_well ?? '');
  const [needsAttention, setNeedsAttention] = useState(
    initialNote?.needs_attention ?? ''
  );
  const [generalNote, setGeneralNote] = useState(initialNote?.general_note ?? '');
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved' | 'error'>(
    initialNote ? 'saved' : 'idle'
  );
  const [saveError, setSaveError] = useState<string | null>(null);

  const dirtyRef = useRef(false);
  const mountedRef = useRef(true);
  const latestRef = useRef({
    wentWell: initialNote?.went_well ?? '',
    needsAttention: initialNote?.needs_attention ?? '',
    generalNote: initialNote?.general_note ?? '',
  });
  const onSavedRef = useRef(onSaved);

  useEffect(() => {
    onSavedRef.current = onSaved;
  }, [onSaved]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    latestRef.current = { wentWell, needsAttention, generalNote };
    if (!dirtyRef.current) return;

    const timer = setTimeout(async () => {
      if (mountedRef.current) {
        setSaveState('saving');
        setSaveError(null);
      }
      try {
        await dailyNoteRepository.upsert(userId, {
          noteDate,
          wentWell,
          needsAttention,
          generalNote,
        });
        dirtyRef.current = false;
        if (mountedRef.current) {
          setSaveState('saved');
        }
        onSavedRef.current();
      } catch (e) {
        if (mountedRef.current) {
          setSaveState('error');
          setSaveError(e instanceof Error ? e.message : 'Unable to save reflection locally.');
        }
      }
    }, 500);

    return () => clearTimeout(timer);
  }, [wentWell, needsAttention, generalNote, userId, noteDate]);

  useEffect(() => {
    return () => {
      if (dirtyRef.current) {
        void dailyNoteRepository
          .upsert(userId, {
            noteDate,
            ...latestRef.current,
          })
          .then(() => onSavedRef.current())
          .catch(() => undefined);
      }
    };
  }, [userId, noteDate]);

  return (
    <>
      <View style={styles.statusBanner}>
        {saveState === 'saved' ? <Check size={14} color={colors.success} /> : null}
        {saveState === 'error' ? <AlertCircle size={14} color={colors.danger} /> : null}
        <Text
          style={[
            TYPOGRAPHY.label,
            { color: saveState === 'error' ? colors.danger : colors.muted },
          ]}
        >
          {saveState === 'saving'
            ? 'Saving...'
            : saveState === 'error'
              ? saveError ?? 'Could not save reflection.'
              : saveState === 'saved'
                ? 'Saved offline & ready'
                : 'Optional · autosaves as you write'}
        </Text>
      </View>

      <TextArea
        label="What went well today?"
        placeholder="Wins, progress, or things that felt clear..."
        value={wentWell}
        onChangeText={(t) => {
          dirtyRef.current = true;
          setSaveState('saving');
          setWentWell(t);
        }}
        minHeight={112}
      />

      <TextArea
        label="What needs attention tomorrow?"
        placeholder="Open threads, blockers, or follow-ups to remember..."
        value={needsAttention}
        onChangeText={(t) => {
          dirtyRef.current = true;
          setSaveState('saving');
          setNeedsAttention(t);
        }}
        minHeight={112}
      />

      <TextArea
        label="General notes (optional)"
        placeholder="Context, learnings, or client notes..."
        value={generalNote}
        onChangeText={(t) => {
          dirtyRef.current = true;
          setSaveState('saving');
          setGeneralNote(t);
        }}
        minHeight={104}
      />
    </>
  );
}

export default function DailyReflectionScreen() {
  const { date } = useLocalSearchParams<{ date?: string }>();
  const noteDate = date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : toLocalDateString();
  const queryClient = useQueryClient();
  const { user, triggerSync } = useAuth();
  const userId = user?.id;

  const noteQuery = useQuery({
    queryKey: ['dailyNote', userId, noteDate],
    enabled: Boolean(userId),
    queryFn: () => dailyNoteRepository.getByDate(userId!, noteDate),
  });

  const handleSaved = useCallback(() => {
    if (!userId) return;
    void queryClient.invalidateQueries({ queryKey: ['dailyNote', userId, noteDate] });
    void queryClient.invalidateQueries({ queryKey: ['reports'] });
    void triggerSync();
  }, [queryClient, triggerSync, userId, noteDate]);

  return (
    <ScreenContainer keyboardAware>
      <ScreenHeader title="Daily Reflection" />

      <View style={styles.content}>
        <EditorialTitle
          title="Daily Reflection"
          subtitle={formatFullDate(noteDate)}
        />

        {noteQuery.isLoading || !userId ? (
          <LoadingSkeleton lines={3} />
        ) : noteQuery.isError ? (
          <ErrorState
            message="Could not load this day's reflection."
            onRetry={() => noteQuery.refetch()}
          />
        ) : (
          <ReflectionEditorForm
            key={`${userId}-${noteDate}`}
            userId={userId}
            noteDate={noteDate}
            initialNote={noteQuery.data ?? null}
            onSaved={handleSaved}
          />
        )}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  content: { gap: SPACING.base },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
});
