import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { Check } from 'lucide-react-native';
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { LoadingSkeleton } from '@/design-system/components/Feedback';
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
  const [saveState, setSaveState] = useState<'idle' | 'saving' | 'saved'>(
    initialNote ? 'saved' : 'idle'
  );

  const dirtyRef = useRef(false);
  const latestRef = useRef({
    wentWell: initialNote?.went_well ?? '',
    needsAttention: initialNote?.needs_attention ?? '',
    generalNote: initialNote?.general_note ?? '',
  });

  useEffect(() => {
    latestRef.current = { wentWell, needsAttention, generalNote };
    if (!dirtyRef.current) return;

    const timer = setTimeout(async () => {
      setSaveState('saving');
      await dailyNoteRepository.upsert(userId, {
        noteDate,
        wentWell,
        needsAttention,
        generalNote,
      });
      dirtyRef.current = false;
      setSaveState('saved');
      onSaved();
    }, 500);

    return () => clearTimeout(timer);
  }, [wentWell, needsAttention, generalNote, userId, noteDate, onSaved]);

  useEffect(() => {
    return () => {
      if (dirtyRef.current) {
        void dailyNoteRepository.upsert(userId, {
          noteDate,
          ...latestRef.current,
        });
      }
    };
  }, [userId, noteDate]);

  return (
    <>
      <View style={styles.statusBanner}>
        {saveState === 'saved' ? <Check size={14} color={colors.success} /> : null}
        <Text style={[TYPOGRAPHY.label, { color: colors.muted }]}>
          {saveState === 'saving'
            ? 'Saving...'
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

  const noteQuery = useQuery({
    queryKey: ['dailyNote', user?.id, noteDate],
    enabled: Boolean(user?.id),
    queryFn: () => dailyNoteRepository.getByDate(user!.id, noteDate),
  });

  return (
    <ScreenContainer keyboardAware>
      <ScreenHeader title="Daily Reflection" />

      <View style={styles.content}>
        <EditorialTitle
          title="Daily Reflection"
          subtitle={formatFullDate(noteDate)}
        />

        {noteQuery.isLoading || !user ? (
          <LoadingSkeleton lines={3} />
        ) : (
          <ReflectionEditorForm
            key={noteQuery.data?.id ?? `new-${noteDate}`}
            userId={user.id}
            noteDate={noteDate}
            initialNote={noteQuery.data ?? null}
            onSaved={() => {
              queryClient.invalidateQueries({ queryKey: ['dailyNote', user.id, noteDate] });
              queryClient.invalidateQueries({ queryKey: ['reports'] });
              void triggerSync();
            }}
          />
        )}
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  content: {
    gap: SPACING.lg,
    paddingTop: SPACING.xs,
  },
});
