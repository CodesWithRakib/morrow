import {
  AI_ARTIFACT_STATUSES,
  AI_ARTIFACT_TYPES,
  MEMORY_IMPORTANCES,
  MEMORY_KINDS,
  MEMORY_RELATION_TYPES,
  MEMORY_REVIEW_STATUSES,
  MEMORY_SOURCE_TYPES,
  aiArtifactRecordSchema,
  aiArtifactSchema,
  manualActivitySchema,
  memoryCaptureSchema,
  memoryDraftSchema,
  memoryItemRecordSchema,
  memoryRelationRecordSchema,
  memoryRelationSchema,
  memorySourceRecordSchema,
  memorySourceSchema,
  memoryUpdateSchema,
  projectSchema,
  quickNoteSchema,
  signupSchema,
} from '@/domain/schemas';

const UUID_1 = '11111111-1111-4111-8111-111111111111';
const UUID_2 = '22222222-2222-4222-8222-222222222222';
const UUID_3 = '33333333-3333-4333-8333-333333333333';
const UUID_4 = '44444444-4444-4444-8444-444444444444';
const UUID_5 = '55555555-5555-4555-8555-555555555555';
const VALID_TS = '2026-12-05T10:30:00.000Z';
const VALID_SHA256 = 'a'.repeat(64);

describe('Centralized Zod Validation Schemas', () => {
  test('validates signup password strength and terms acceptance', () => {
    const bad = signupSchema.safeParse({
      displayName: 'A',
      email: 'not-an-email',
      password: 'short',
      confirmPassword: 'other',
      acceptTerms: false,
    });
    expect(bad.success).toBe(false);

    const good = signupSchema.safeParse({
      displayName: 'Arif Rahman',
      email: 'arif@example.com',
      password: 'Password123',
      confirmPassword: 'Password123',
      acceptTerms: true,
    });
    expect(good.success).toBe(true);
  });

  test('allows optional project on quick note while requiring title', () => {
    expect(quickNoteSchema.safeParse({ title: '   ' }).success).toBe(false);
    expect(
      quickNoteSchema.safeParse({ title: 'Reviewed migration script', projectId: null }).success
    ).toBe(true);
  });

  test('enforces end time after start time on manual time range entries', () => {
    const invalidRange = manualActivitySchema.safeParse({
      title: 'Client sync',
      activityDate: '2026-12-05',
      entryMode: 'time_range',
      startTime: '14:00',
      endTime: '13:00',
    });
    expect(invalidRange.success).toBe(false);

    const validDuration = manualActivitySchema.safeParse({
      title: 'Client sync',
      activityDate: '2026-12-05',
      entryMode: 'duration',
      durationMinutes: 45,
    });
    expect(validDuration.success).toBe(true);
  });

  test('validates curated project palette colors', () => {
    expect(
      projectSchema.safeParse({ name: 'Morrow', color: 'neon_pink' }).success
    ).toBe(false);
    expect(
      projectSchema.safeParse({ name: 'Morrow', color: 'clay' }).success
    ).toBe(true);
  });
});

describe('Work Memory Domain Zod Schemas (MOR-001)', () => {
  describe('MemorySource validation', () => {
    test('accepts valid source records across all source types', () => {
      for (const sourceType of MEMORY_SOURCE_TYPES) {
        const res = memorySourceSchema.safeParse({
          sourceType,
          projectId: sourceType === 'manual' ? null : UUID_1,
          externalId:
            sourceType === 'github_import' ? 'github:morrow/app#pr-42' : null,
          contentHash: VALID_SHA256,
          sourceUrl:
            sourceType === 'link' ? 'https://github.com/morrow/app/pull/42' : null,
          rawText: 'Original unedited capture text',
          metadataJson: '{"durationMs":12000}',
          capturedAt: VALID_TS,
        });
        expect(res.success).toBe(true);
      }

      const persisted = memorySourceRecordSchema.safeParse({
        id: UUID_1,
        user_id: UUID_2,
        project_id: null,
        source_type: 'voice',
        external_id: 'voice:rec-001',
        content_hash: VALID_SHA256,
        source_url: null,
        raw_text: 'Spoken memo transcript',
        metadata_json: '{"durationMs":4500}',
        captured_at: VALID_TS,
        version: 1,
        created_at: VALID_TS,
        updated_at: VALID_TS,
        deleted_at: null,
      });
      expect(persisted.success).toBe(true);
    });

    test('rejects invalid source records, bad hashes, non-object JSON, and missing channel fields', () => {
      expect(
        memorySourceSchema.safeParse({
          sourceType: 'link',
          sourceUrl: null,
          capturedAt: VALID_TS,
        }).success
      ).toBe(false);

      expect(
        memorySourceSchema.safeParse({
          sourceType: 'github_import',
          externalId: null,
          capturedAt: VALID_TS,
        }).success
      ).toBe(false);

      expect(
        memorySourceSchema.safeParse({
          sourceType: 'voice',
          contentHash: 'not-sha256',
          capturedAt: VALID_TS,
        }).success
      ).toBe(false);

      expect(
        memorySourceSchema.safeParse({
          sourceType: 'manual',
          metadataJson: '["array-not-object"]',
          capturedAt: VALID_TS,
        }).success
      ).toBe(false);

      expect(
        memorySourceSchema.safeParse({
          sourceType: 'manual',
          rawText: 'x'.repeat(20001),
          capturedAt: VALID_TS,
        }).success
      ).toBe(false);

      expect(
        memorySourceSchema.safeParse({
          sourceType: 'unknown_channel',
          capturedAt: VALID_TS,
        }).success
      ).toBe(false);

      expect(
        memorySourceSchema.safeParse({
          sourceType: 'manual',
          capturedAt: '2026-12-05',
        }).success
      ).toBe(false);
    });
  });

  describe('MemoryItem kinds, statuses, review statuses, nullability, and boundaries', () => {
    test('accepts every MemoryItem kind and importance with valid default status', () => {
      for (const kind of MEMORY_KINDS) {
        for (const importance of MEMORY_IMPORTANCES) {
          const parsed = memoryCaptureSchema.safeParse({
            kind,
            importance,
            title: `Valid ${kind} memory`,
            body: kind === 'resource' ? '' : 'Context details',
            resourceUrl:
              kind === 'resource' ? 'https://docs.expo.dev/versions/latest/' : null,
            memoryDate: '2026-12-05',
            occurredAt: VALID_TS,
          });
          expect(parsed.success).toBe(true);
          if (parsed.success) {
            expect(parsed.data.reviewStatus).toBe('approved');
            expect(parsed.data.status).toBe('active');
          }
        }
      }
    });

    test('validates kind-specific status transitions and resolved_at rules on persisted records', () => {
      const validPairs: {
        kind: (typeof MEMORY_KINDS)[number];
        status: 'active' | 'resolved' | 'completed' | 'archived';
        resolved_at: string | null;
      }[] = [
        { kind: 'note', status: 'active', resolved_at: null },
        { kind: 'note', status: 'archived', resolved_at: null },
        { kind: 'decision', status: 'archived', resolved_at: null },
        { kind: 'blocker', status: 'resolved', resolved_at: VALID_TS },
        { kind: 'next_step', status: 'completed', resolved_at: VALID_TS },
        { kind: 'blocker', status: 'archived', resolved_at: VALID_TS },
      ];

      for (const pair of validPairs) {
        const res = memoryItemRecordSchema.safeParse({
          id: UUID_1,
          user_id: UUID_2,
          project_id: UUID_3,
          activity_id: UUID_4,
          time_session_id: UUID_5,
          daily_note_id: null,
          source_id: null,
          kind: pair.kind,
          title: 'Valid record',
          body: 'Detailed notes',
          status: pair.status,
          review_status: 'approved',
          importance: 'normal',
          resource_url: null,
          tags_json: '["sync","sqlite"]',
          metadata_json: '{}',
          memory_date: '2026-12-05',
          occurred_at: VALID_TS,
          resolved_at: pair.resolved_at,
          version: 1,
          created_at: VALID_TS,
          updated_at: VALID_TS,
          deleted_at: null,
        });
        expect(res.success).toBe(true);
      }

      // Disallowed kind/status combinations
      expect(
        memoryCaptureSchema.safeParse({
          kind: 'note',
          status: 'resolved',
          title: 'Invalid status for note',
          memoryDate: '2026-12-05',
          occurredAt: VALID_TS,
        }).success
      ).toBe(false);

      expect(
        memoryCaptureSchema.safeParse({
          kind: 'blocker',
          status: 'completed',
          title: 'Invalid status for blocker',
          memoryDate: '2026-12-05',
          occurredAt: VALID_TS,
        }).success
      ).toBe(false);

      expect(
        memoryCaptureSchema.safeParse({
          kind: 'next_step',
          status: 'resolved',
          title: 'Invalid status for next_step',
          memoryDate: '2026-12-05',
          occurredAt: VALID_TS,
        }).success
      ).toBe(false);

      // Missing resolved_at on resolved blocker
      expect(
        memoryItemRecordSchema.safeParse({
          id: UUID_1,
          user_id: UUID_2,
          project_id: null,
          activity_id: null,
          time_session_id: null,
          daily_note_id: null,
          source_id: null,
          kind: 'blocker',
          title: 'Resolved without timestamp',
          body: '',
          status: 'resolved',
          review_status: 'approved',
          importance: 'high',
          resource_url: null,
          tags_json: '[]',
          metadata_json: '{}',
          memory_date: '2026-12-05',
          occurred_at: VALID_TS,
          resolved_at: null,
          version: 2,
          created_at: VALID_TS,
          updated_at: VALID_TS,
          deleted_at: null,
        }).success
      ).toBe(false);

      // Non-null resolved_at on active item
      expect(
        memoryItemRecordSchema.safeParse({
          id: UUID_1,
          user_id: UUID_2,
          project_id: null,
          activity_id: null,
          time_session_id: null,
          daily_note_id: null,
          source_id: null,
          kind: 'blocker',
          title: 'Active with resolved_at',
          body: '',
          status: 'active',
          review_status: 'approved',
          importance: 'high',
          resource_url: null,
          tags_json: '[]',
          metadata_json: '{}',
          memory_date: '2026-12-05',
          occurred_at: VALID_TS,
          resolved_at: VALID_TS,
          version: 1,
          created_at: VALID_TS,
          updated_at: VALID_TS,
          deleted_at: null,
        }).success
      ).toBe(false);
    });

    test('validates every review_status and draft-vs-approved isolation semantics', () => {
      for (const reviewStatus of MEMORY_REVIEW_STATUSES) {
        const res = memoryItemRecordSchema.safeParse({
          id: UUID_1,
          user_id: UUID_2,
          project_id: null,
          activity_id: null,
          time_session_id: null,
          daily_note_id: null,
          source_id: UUID_3,
          kind: 'decision',
          title: 'Keep SQLite FTS5 optional',
          body: 'Supports Web fallback',
          status: 'active',
          review_status: reviewStatus,
          importance: 'normal',
          resource_url: null,
          tags_json: '[]',
          metadata_json: '{}',
          memory_date: '2026-12-05',
          occurred_at: VALID_TS,
          resolved_at: null,
          version: 1,
          created_at: VALID_TS,
          updated_at: VALID_TS,
          deleted_at: null,
        });
        expect(res.success).toBe(true);
      }

      // Draft intake defaults to 'draft' and cannot bypass straight to 'approved'
      const defaultDraft = memoryDraftSchema.safeParse({
        kind: 'learning',
        title: 'Extracted learning from voice memo',
        memoryDate: '2026-12-05',
        occurredAt: VALID_TS,
      });
      expect(defaultDraft.success).toBe(true);
      if (defaultDraft.success) {
        expect(defaultDraft.data.reviewStatus).toBe('draft');
      }

      expect(
        memoryDraftSchema.safeParse({
          kind: 'learning',
          title: 'Attempt bypass',
          reviewStatus: 'approved',
          memoryDate: '2026-12-05',
          occurredAt: VALID_TS,
        }).success
      ).toBe(false);

      expect(
        memoryCaptureSchema.safeParse({
          kind: 'note',
          title: 'Bad review status',
          reviewStatus: 'pending_magic',
          memoryDate: '2026-12-05',
          occurredAt: VALID_TS,
        }).success
      ).toBe(false);
    });

    test('enforces boundary limits, resource URL schemes, optional relationships, and invalid IDs/timestamps', () => {
      // Exact title boundaries: 1 and 200 pass, 0 (whitespace) and 201 fail
      expect(
        memoryCaptureSchema.safeParse({
          kind: 'note',
          title: 'A',
          memoryDate: '2026-12-05',
          occurredAt: VALID_TS,
        }).success
      ).toBe(true);
      expect(
        memoryCaptureSchema.safeParse({
          kind: 'note',
          title: 'A'.repeat(200),
          memoryDate: '2026-12-05',
          occurredAt: VALID_TS,
        }).success
      ).toBe(true);
      expect(
        memoryCaptureSchema.safeParse({
          kind: 'note',
          title: '   ',
          memoryDate: '2026-12-05',
          occurredAt: VALID_TS,
        }).success
      ).toBe(false);
      expect(
        memoryCaptureSchema.safeParse({
          kind: 'note',
          title: 'A'.repeat(201),
          memoryDate: '2026-12-05',
          occurredAt: VALID_TS,
        }).success
      ).toBe(false);

      // Body boundary: 8000 vs 8001
      expect(
        memoryCaptureSchema.safeParse({
          kind: 'note',
          title: 'Max body',
          body: 'b'.repeat(8000),
          memoryDate: '2026-12-05',
          occurredAt: VALID_TS,
        }).success
      ).toBe(true);
      expect(
        memoryCaptureSchema.safeParse({
          kind: 'note',
          title: 'Over body',
          body: 'b'.repeat(8001),
          memoryDate: '2026-12-05',
          occurredAt: VALID_TS,
        }).success
      ).toBe(false);

      // Tags limit: 10 vs 11, and tag length 32 vs 33
      expect(
        memoryCaptureSchema.safeParse({
          kind: 'note',
          title: 'Tagged',
          tags: Array.from({ length: 10 }, (_, i) => `tag-${i}`),
          memoryDate: '2026-12-05',
          occurredAt: VALID_TS,
        }).success
      ).toBe(true);
      expect(
        memoryCaptureSchema.safeParse({
          kind: 'note',
          title: 'Too many tags',
          tags: Array.from({ length: 11 }, (_, i) => `tag-${i}`),
          memoryDate: '2026-12-05',
          occurredAt: VALID_TS,
        }).success
      ).toBe(false);
      expect(
        memoryCaptureSchema.safeParse({
          kind: 'note',
          title: 'Tag too long',
          tags: ['t'.repeat(33)],
          memoryDate: '2026-12-05',
          occurredAt: VALID_TS,
        }).success
      ).toBe(false);

      // Resource URL scheme allowlist & resource requirement
      for (const url of [
        'https://supabase.com/docs',
        'http://localhost:8081',
        'file:///Users/dev/My Spec.pdf',
        'doc://contract-v1',
      ]) {
        expect(
          memoryCaptureSchema.safeParse({
            kind: 'resource',
            title: 'Valid resource',
            resourceUrl: url,
            memoryDate: '2026-12-05',
            occurredAt: VALID_TS,
          }).success
        ).toBe(true);
      }

      for (const badUrl of ['javascript:alert(1)', 'javascript://x', 'ftp://files.example.com']) {
        expect(
          memoryCaptureSchema.safeParse({
            kind: 'resource',
            title: 'Bad scheme',
            resourceUrl: badUrl,
            memoryDate: '2026-12-05',
            occurredAt: VALID_TS,
          }).success
        ).toBe(false);
      }

      // Resource with neither resourceUrl nor descriptive body fails
      expect(
        memoryCaptureSchema.safeParse({
          kind: 'resource',
          title: 'Empty resource',
          body: '   ',
          resourceUrl: null,
          memoryDate: '2026-12-05',
          occurredAt: VALID_TS,
        }).success
      ).toBe(false);

      // Optional relationship UUIDs: valid vs invalid
      expect(
        memoryCaptureSchema.safeParse({
          kind: 'decision',
          title: 'Linked memory',
          projectId: UUID_1,
          activityId: UUID_2,
          timeSessionId: UUID_3,
          dailyNoteId: UUID_4,
          sourceId: UUID_5,
          memoryDate: '2026-12-05',
          occurredAt: VALID_TS,
        }).success
      ).toBe(true);

      expect(
        memoryCaptureSchema.safeParse({
          kind: 'decision',
          title: 'Bad activityId',
          activityId: 'not-a-uuid',
          memoryDate: '2026-12-05',
          occurredAt: VALID_TS,
        }).success
      ).toBe(false);

      // Bad dates & timestamps
      expect(
        memoryCaptureSchema.safeParse({
          kind: 'note',
          title: 'Bad date',
          memoryDate: '12/05/2026',
          occurredAt: VALID_TS,
        }).success
      ).toBe(false);

      expect(
        memoryCaptureSchema.safeParse({
          kind: 'note',
          title: 'Missing timezone on occurredAt',
          memoryDate: '2026-12-05',
          occurredAt: '2026-12-05T10:30:00',
        }).success
      ).toBe(false);

      // Update schema rejects missing required fields
      expect(
        memoryUpdateSchema.safeParse({
          projectId: null,
          kind: 'note',
          title: '',
          body: '',
          status: 'active',
          importance: 'normal',
          resourceUrl: null,
          tags: [],
          metadataJson: '{}',
          memoryDate: '2026-12-05',
          occurredAt: VALID_TS,
        }).success
      ).toBe(false);
    });
  });

  describe('MemoryRelation validation', () => {
    test('accepts valid memory-to-memory and memory-to-activity relations across all types', () => {
      for (const relationType of MEMORY_RELATION_TYPES) {
        expect(
          memoryRelationSchema.safeParse({
            fromMemoryId: UUID_1,
            toMemoryId: UUID_2,
            toActivityId: null,
            relationType,
            note: 'Decision resolves blocker',
          }).success
        ).toBe(true);

        expect(
          memoryRelationSchema.safeParse({
            fromMemoryId: UUID_1,
            toMemoryId: null,
            toActivityId: UUID_3,
            relationType,
          }).success
        ).toBe(true);
      }

      expect(
        memoryRelationRecordSchema.safeParse({
          id: UUID_1,
          user_id: UUID_2,
          from_memory_id: UUID_3,
          to_memory_id: UUID_4,
          to_activity_id: null,
          relation_type: 'resolves',
          note: '',
          version: 1,
          created_at: VALID_TS,
          updated_at: VALID_TS,
          deleted_at: null,
        }).success
      ).toBe(true);
    });

    test('rejects self-loops, missing/dual targets, invalid enum, and overlong note', () => {
      // Self-loop
      expect(
        memoryRelationSchema.safeParse({
          fromMemoryId: UUID_1,
          toMemoryId: UUID_1,
          relationType: 'relates_to',
        }).success
      ).toBe(false);

      // Both targets null
      expect(
        memoryRelationSchema.safeParse({
          fromMemoryId: UUID_1,
          toMemoryId: null,
          toActivityId: null,
          relationType: 'relates_to',
        }).success
      ).toBe(false);

      // Both targets provided (violates XOR)
      expect(
        memoryRelationSchema.safeParse({
          fromMemoryId: UUID_1,
          toMemoryId: UUID_2,
          toActivityId: UUID_3,
          relationType: 'evidences',
        }).success
      ).toBe(false);

      // Invalid relationType
      expect(
        memoryRelationSchema.safeParse({
          fromMemoryId: UUID_1,
          toMemoryId: UUID_2,
          relationType: 'duplicates',
        }).success
      ).toBe(false);

      // Note > 300 chars
      expect(
        memoryRelationSchema.safeParse({
          fromMemoryId: UUID_1,
          toMemoryId: UUID_2,
          relationType: 'relates_to',
          note: 'n'.repeat(301),
        }).success
      ).toBe(false);
    });
  });

  describe('AIArtifact validation', () => {
    test('accepts all valid artifact types, statuses, and citation payloads', () => {
      const citation = {
        entity_type: 'memory_item' as const,
        entity_id: UUID_3,
        title: 'Chosen Supabase Edge gateway',
        date_label: '2026-12-05',
        excerpt: 'API keys stay strictly server-side.',
      };

      for (const artifactType of AI_ARTIFACT_TYPES) {
        for (const status of AI_ARTIFACT_STATUSES) {
          expect(
            aiArtifactSchema.safeParse({
              projectId: UUID_1,
              artifactType,
              promptText: 'Summarize project decisions',
              title: 'Project Brief',
              content: 'Summary grounded in recorded decisions.',
              citations: [citation],
              sourceSnapshotAt: VALID_TS,
              provider: 'gemini',
              model: 'gemini-2.5-flash',
              status,
            }).success
          ).toBe(true);
        }
      }

      expect(
        aiArtifactRecordSchema.safeParse({
          id: UUID_1,
          user_id: UUID_2,
          project_id: null,
          artifact_type: 'ask_answer',
          prompt_text: 'Why did we keep FTS5 optional?',
          title: 'Ask Morrow Answer',
          content: 'Expo Web wa-sqlite lacks FTS5 by default.',
          citations_json: JSON.stringify([citation]),
          source_snapshot_at: VALID_TS,
          provider: 'gemini',
          model: 'gemini-2.5-flash',
          status: 'saved',
          version: 1,
          created_at: VALID_TS,
          updated_at: VALID_TS,
          deleted_at: null,
        }).success
      ).toBe(true);
    });

    test('rejects invalid artifact types, malformed citations JSON, missing content, and bad timestamps', () => {
      expect(
        aiArtifactSchema.safeParse({
          artifactType: 'autonomous_plan',
          title: 'Invalid type',
          content: 'Text',
          sourceSnapshotAt: VALID_TS,
        }).success
      ).toBe(false);

      expect(
        aiArtifactSchema.safeParse({
          artifactType: 'project_summary',
          title: 'Missing content',
          content: '',
          sourceSnapshotAt: VALID_TS,
        }).success
      ).toBe(false);

      expect(
        aiArtifactSchema.safeParse({
          artifactType: 'ask_answer',
          title: 'Bad citation entity_id',
          content: 'Grounded text',
          citations: [
            {
              entity_type: 'memory_item',
              entity_id: 'bad-id',
              title: 'Ref',
              date_label: '2026-12-05',
              excerpt: 'Snippet',
            },
          ],
          sourceSnapshotAt: VALID_TS,
        }).success
      ).toBe(false);

      expect(
        aiArtifactRecordSchema.safeParse({
          id: UUID_1,
          user_id: UUID_2,
          project_id: null,
          artifact_type: 'project_summary',
          prompt_text: '',
          title: 'Malformed JSON citations',
          content: 'Summary',
          citations_json: '{"not":"an-array"}',
          source_snapshot_at: VALID_TS,
          provider: '',
          model: '',
          status: 'saved',
          version: 1,
          created_at: VALID_TS,
          updated_at: VALID_TS,
          deleted_at: null,
        }).success
      ).toBe(false);

      expect(
        aiArtifactSchema.safeParse({
          artifactType: 'project_summary',
          title: 'Invalid snapshot timestamp',
          content: 'Summary',
          sourceSnapshotAt: 'not-a-timestamp',
        }).success
      ).toBe(false);
    });
  });
});
