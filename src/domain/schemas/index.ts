import { z } from 'zod';

export const PROJECT_COLOR_KEYS = [
  'olive',
  'clay',
  'slate',
  'moss',
  'ochre',
  'plum',
  'espresso',
  'cobalt',
] as const;

export const PROJECT_TYPES = ['client', 'product', 'internal', 'learning'] as const;
export const WORK_TYPES = ['developer', 'freelancer', 'both', 'other'] as const;
export const WORKING_STYLES = ['deep_focus', 'client_retainers', 'mixed', 'flexible'] as const;

export const passwordRuleSchema = z
  .string()
  .min(8, 'Password must be at least 8 characters.')
  .regex(/[A-Za-z]/, 'Password must include at least one letter.')
  .regex(/\d/, 'Password must include at least one number.');

export const loginSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

export const signupSchema = z
  .object({
    displayName: z
      .string()
      .trim()
      .min(2, 'Name must be at least 2 characters.')
      .max(80, 'Name must be 80 characters or fewer.'),
    email: z.string().trim().email('Enter a valid email address.'),
    password: passwordRuleSchema,
    confirmPassword: z.string().min(1, 'Please confirm your password.'),
    acceptTerms: z.boolean().refine((v) => v === true, {
      message: 'Please accept the Terms and Privacy Policy to continue.',
    }),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

export const forgotPasswordSchema = z.object({
  email: z.string().trim().email('Enter a valid email address.'),
});

export const resetPasswordSchema = z
  .object({
    password: passwordRuleSchema,
    confirmPassword: z.string().min(1, 'Please confirm your password.'),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: 'Passwords do not match.',
    path: ['confirmPassword'],
  });

export const workPreferencesSchema = z.object({
  workType: z.enum(WORK_TYPES),
  workingStyle: z.enum(WORKING_STYLES),
  dailyTargetMinutes: z.number().int().min(0).max(960).nullable(),
  dailyReminderEnabled: z.boolean(),
});

export const projectSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Project name is required.')
    .max(80, 'Project name must be 80 characters or fewer.'),
  description: z
    .string()
    .trim()
    .max(500, 'Description must be 500 characters or fewer.')
    .default(''),
  projectType: z.enum(PROJECT_TYPES).default('client'),
  color: z.enum(PROJECT_COLOR_KEYS).default('olive'),
  status: z.enum(['active', 'archived']).default('active'),
});

export const quickNoteSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Tell Morrow what you worked on.')
    .max(160, 'Title must be 160 characters or fewer.'),
  projectId: z.string().uuid().nullable().optional(),
  status: z.enum(['completed', 'in_progress']).default('completed'),
});

export const startTimerSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Enter an activity title to start timing.')
    .max(160, 'Title must be 160 characters or fewer.'),
  projectId: z.string().uuid().nullable().optional(),
});

const dateRegex = /^\d{4}-\d{2}-\d{2}$/;
const timeRegex = /^([01]\d|2[0-3]):[0-5]\d$/;

export const manualActivitySchema = z
  .object({
    title: z
      .string()
      .trim()
      .min(1, 'Activity title is required.')
      .max(160, 'Title must be 160 characters or fewer.'),
    projectId: z.string().uuid().nullable().optional(),
    activityDate: z.string().regex(dateRegex, 'Choose a valid date (YYYY-MM-DD).'),
    entryMode: z.enum(['duration', 'time_range']),
    durationMinutes: z.number().int().min(1, 'Duration must be at least 1 minute.').max(1440, 'Max 24 hours per entry.').optional(),
    startTime: z.string().regex(timeRegex, 'Use 24h HH:MM format.').optional(),
    endTime: z.string().regex(timeRegex, 'Use 24h HH:MM format.').optional(),
    description: z.string().max(4000, 'Description is too long.').default(''),
    status: z.enum(['completed', 'in_progress']).default('completed'),
    allowOverlap: z.boolean().default(false),
  })
  .superRefine((val, ctx) => {
    if (val.entryMode === 'duration') {
      if (!val.durationMinutes || val.durationMinutes < 1) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Duration must be at least 1 minute.',
          path: ['durationMinutes'],
        });
      }
    } else {
      if (!val.startTime) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Start time is required.',
          path: ['startTime'],
        });
      }
      if (!val.endTime) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'End time is required.',
          path: ['endTime'],
        });
      }
      if (val.startTime && val.endTime && val.endTime <= val.startTime) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'End time must be after start time.',
          path: ['endTime'],
        });
      }
    }
  });

export const editActivitySchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, 'Activity title is required.')
    .max(160, 'Title must be 160 characters or fewer.'),
  projectId: z.string().uuid().nullable(),
  activityDate: z.string().regex(dateRegex, 'Choose a valid date (YYYY-MM-DD).'),
  status: z.enum(['completed', 'in_progress']),
  description: z.string().max(4000, 'Description is too long.'),
  overrideDurationMinutes: z.number().int().min(0).max(1440).nullable().optional(),
});

export const dailyNoteSchema = z.object({
  noteDate: z.string().regex(dateRegex),
  wentWell: z.string().max(4000),
  needsAttention: z.string().max(4000),
  generalNote: z.string().max(4000),
});

export const reportEditorSchema = z.object({
  title: z.string().trim().min(1, 'Report title is required.').max(160),
  editedContent: z.string().trim().min(1, 'Report content cannot be empty.'),
});

export type LoginFormValues = z.infer<typeof loginSchema>;
export type SignupFormValues = z.infer<typeof signupSchema>;
export type ForgotPasswordFormValues = z.infer<typeof forgotPasswordSchema>;
export type ResetPasswordFormValues = z.infer<typeof resetPasswordSchema>;
export type ProjectFormValues = z.infer<typeof projectSchema>;
export type QuickNoteFormValues = z.infer<typeof quickNoteSchema>;
export type ManualActivityFormValues = z.infer<typeof manualActivitySchema>;
export type EditActivityFormValues = z.infer<typeof editActivitySchema>;

// ============================================================================
// Work Memory Domain Schemas (Phase 1 — MOR-001)
// ============================================================================

export const MEMORY_KINDS = [
  'note',
  'decision',
  'blocker',
  'learning',
  'next_step',
  'resource',
] as const;

export const MEMORY_STATUSES = [
  'active',
  'resolved',
  'completed',
  'archived',
] as const;

export const MEMORY_REVIEW_STATUSES = ['approved', 'draft', 'rejected'] as const;

export const MEMORY_IMPORTANCES = ['low', 'normal', 'high'] as const;

export const MEMORY_SOURCE_TYPES = [
  'manual',
  'timer',
  'voice',
  'link',
  'document',
  'ai_smart_capture',
  'github_import',
] as const;

export const MEMORY_RELATION_TYPES = [
  'resolves',
  'blocks',
  'relates_to',
  'derived_from',
  'supersedes',
  'follows_up',
  'evidences',
] as const;

export const AI_ARTIFACT_TYPES = [
  'project_summary',
  'ask_answer',
  'smart_capture_preview',
] as const;

export const AI_ARTIFACT_STATUSES = ['draft', 'saved', 'dismissed'] as const;

export const AI_CITATION_ENTITY_TYPES = [
  'activity',
  'memory_item',
  'daily_note',
  'project',
] as const;

const isoUtcOrOffsetRegex =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;

export const isoTimestampSchema = z
  .string()
  .refine((val) => isoUtcOrOffsetRegex.test(val) && Number.isFinite(Date.parse(val)), {
    message: 'Enter a valid ISO-8601 timestamp.',
  });

const sha256HexRegex = /^[a-f0-9]{64}$/i;

function isAllowedResourceUri(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2000) return false;
  const match = /^([a-z][a-z0-9+.-]*):\/\//i.exec(trimmed);
  if (!match) return false;
  const scheme = match[1]?.toLowerCase();
  if (scheme !== 'http' && scheme !== 'https' && scheme !== 'file' && scheme !== 'doc') {
    return false;
  }
  const rest = trimmed.slice(match[0].length);
  if (!rest || /\s/.test(rest)) {
    return scheme === 'file' && rest.length > 0 && !rest.startsWith(' ');
  }
  if (scheme === 'http' || scheme === 'https') {
    try {
      const parsed = new URL(trimmed);
      return Boolean(parsed.hostname);
    } catch {
      return false;
    }
  }
  return rest.length > 0;
}

export const resourceUrlSchema = z
  .string()
  .trim()
  .max(2000, 'Resource URL must be 2000 characters or fewer.')
  .refine(isAllowedResourceUri, {
    message: 'Use a valid http://, https://, file://, or doc:// reference.',
  });

export function createJsonObjectStringSchema(maxChars: number = 16384) {
  return z
    .string()
    .max(maxChars, `Metadata JSON must be ${maxChars} characters or fewer.`)
    .refine((raw) => {
      try {
        const parsed = JSON.parse(raw);
        return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed);
      } catch {
        return false;
      }
    }, 'Metadata must be a valid JSON object.');
}

export const memoryMetadataJsonSchema = createJsonObjectStringSchema(16384);

export const memoryTagsSchema = z
  .array(
    z
      .string()
      .trim()
      .min(1, 'Tag cannot be empty.')
      .max(32, 'Tag must be 32 characters or fewer.')
  )
  .max(10, 'At most 10 tags are allowed.');

export const memoryTagsJsonSchema = z.string().superRefine((raw, ctx) => {
  try {
    const parsed = JSON.parse(raw);
    const result = memoryTagsSchema.safeParse(parsed);
    if (!result.success) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: result.error.issues[0]?.message ?? 'Invalid tags JSON array.',
      });
    }
  } catch {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Tags must be a valid JSON array.',
    });
  }
});

const ALLOWED_STATUSES_BY_KIND: Record<
  (typeof MEMORY_KINDS)[number],
  readonly (typeof MEMORY_STATUSES)[number][]
> = {
  note: ['active', 'archived'],
  decision: ['active', 'archived'],
  blocker: ['active', 'resolved', 'archived'],
  learning: ['active', 'archived'],
  next_step: ['active', 'completed', 'archived'],
  resource: ['active', 'archived'],
};

function validateMemoryKindStatusConsistency(
  kind: (typeof MEMORY_KINDS)[number],
  status: (typeof MEMORY_STATUSES)[number],
  resolvedAt: string | null | undefined,
  ctx: z.RefinementCtx,
  checkResolvedAt: boolean
): void {
  if (!ALLOWED_STATUSES_BY_KIND[kind].includes(status)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `Status "${status}" is not valid for memory kind "${kind}".`,
      path: ['status'],
    });
  }
  if (!checkResolvedAt) return;

  if ((status === 'resolved' || status === 'completed') && !resolvedAt) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `resolved_at is required when status is "${status}".`,
      path: ['resolved_at'],
    });
  }
  if (status === 'active' && resolvedAt !== null && resolvedAt !== undefined) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'resolved_at must be null when status is "active".',
      path: ['resolved_at'],
    });
  }
}

export const memorySourceSchema = z
  .object({
    projectId: z.string().uuid().nullable().optional().default(null),
    sourceType: z.enum(MEMORY_SOURCE_TYPES),
    externalId: z.string().trim().min(1).max(500).nullable().optional().default(null),
    contentHash: z
      .string()
      .regex(sha256HexRegex, 'Content hash must be a 64-character SHA-256 hex digest.')
      .nullable()
      .optional()
      .default(null),
    sourceUrl: resourceUrlSchema.nullable().optional().default(null),
    rawText: z
      .string()
      .max(20000, 'Source raw text must be 20,000 characters or fewer.')
      .default(''),
    metadataJson: memoryMetadataJsonSchema.default('{}'),
    capturedAt: isoTimestampSchema,
  })
  .superRefine((val, ctx) => {
    if (val.sourceType === 'link' && !val.sourceUrl) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Link sources require a valid sourceUrl.',
        path: ['sourceUrl'],
      });
    }
    if (val.sourceType === 'github_import' && !val.externalId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'GitHub import sources require an externalId for deduplication.',
        path: ['externalId'],
      });
    }
  });

export const memorySourceRecordSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid(),
  project_id: z.string().uuid().nullable(),
  source_type: z.enum(MEMORY_SOURCE_TYPES),
  external_id: z.string().trim().min(1).max(500).nullable(),
  content_hash: z
    .string()
    .regex(sha256HexRegex, 'Content hash must be a 64-character SHA-256 hex digest.')
    .nullable(),
  source_url: resourceUrlSchema.nullable(),
  raw_text: z.string().max(20000),
  metadata_json: memoryMetadataJsonSchema,
  captured_at: isoTimestampSchema,
  version: z.number().int().min(1),
  created_at: isoTimestampSchema,
  updated_at: isoTimestampSchema,
  deleted_at: isoTimestampSchema.nullable(),
});

const baseMemoryInputShape = {
  projectId: z.string().uuid().nullable().optional().default(null),
  activityId: z.string().uuid().nullable().optional().default(null),
  timeSessionId: z.string().uuid().nullable().optional().default(null),
  dailyNoteId: z.string().uuid().nullable().optional().default(null),
  sourceId: z.string().uuid().nullable().optional().default(null),
  kind: z.enum(MEMORY_KINDS),
  title: z
    .string()
    .trim()
    .min(1, 'Memory title is required.')
    .max(200, 'Memory title must be 200 characters or fewer.'),
  body: z.string().max(8000, 'Memory details must be 8,000 characters or fewer.').default(''),
  status: z.enum(MEMORY_STATUSES).default('active'),
  importance: z.enum(MEMORY_IMPORTANCES).default('normal'),
  resourceUrl: resourceUrlSchema.nullable().optional().default(null),
  tags: memoryTagsSchema.default([]),
  metadataJson: memoryMetadataJsonSchema.default('{}'),
  memoryDate: z.string().regex(dateRegex, 'Choose a valid date (YYYY-MM-DD).'),
  occurredAt: isoTimestampSchema,
};

export const memoryCaptureSchema = z
  .object({
    ...baseMemoryInputShape,
    reviewStatus: z.enum(MEMORY_REVIEW_STATUSES).default('approved'),
  })
  .superRefine((val, ctx) => {
    validateMemoryKindStatusConsistency(val.kind, val.status, null, ctx, false);
    if (val.kind === 'resource' && !val.resourceUrl && val.body.trim().length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Resource memories require a resourceUrl or descriptive body.',
        path: ['resourceUrl'],
      });
    }
  });

export const memoryDraftSchema = z
  .object({
    ...baseMemoryInputShape,
    reviewStatus: z.literal('draft').default('draft'),
  })
  .superRefine((val, ctx) => {
    validateMemoryKindStatusConsistency(val.kind, val.status, null, ctx, false);
    if (val.kind === 'resource' && !val.resourceUrl && val.body.trim().length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Resource drafts require a resourceUrl or descriptive body.',
        path: ['resourceUrl'],
      });
    }
  });

export const memoryUpdateSchema = z
  .object({
    projectId: z.string().uuid().nullable(),
    kind: z.enum(MEMORY_KINDS),
    title: z
      .string()
      .trim()
      .min(1, 'Memory title is required.')
      .max(200, 'Memory title must be 200 characters or fewer.'),
    body: z.string().max(8000, 'Memory details must be 8,000 characters or fewer.'),
    status: z.enum(MEMORY_STATUSES),
    importance: z.enum(MEMORY_IMPORTANCES),
    resourceUrl: resourceUrlSchema.nullable(),
    tags: memoryTagsSchema,
    metadataJson: memoryMetadataJsonSchema,
    memoryDate: z.string().regex(dateRegex, 'Choose a valid date (YYYY-MM-DD).'),
    occurredAt: isoTimestampSchema,
  })
  .superRefine((val, ctx) => {
    validateMemoryKindStatusConsistency(val.kind, val.status, null, ctx, false);
    if (val.kind === 'resource' && !val.resourceUrl && val.body.trim().length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Resource memories require a resourceUrl or descriptive body.',
        path: ['resourceUrl'],
      });
    }
  });

export const memoryItemRecordSchema = z
  .object({
    id: z.string().uuid(),
    user_id: z.string().uuid(),
    project_id: z.string().uuid().nullable(),
    activity_id: z.string().uuid().nullable(),
    time_session_id: z.string().uuid().nullable(),
    daily_note_id: z.string().uuid().nullable(),
    source_id: z.string().uuid().nullable(),
    kind: z.enum(MEMORY_KINDS),
    title: z.string().trim().min(1).max(200),
    body: z.string().max(8000),
    status: z.enum(MEMORY_STATUSES),
    review_status: z.enum(MEMORY_REVIEW_STATUSES),
    importance: z.enum(MEMORY_IMPORTANCES),
    resource_url: resourceUrlSchema.nullable(),
    tags_json: memoryTagsJsonSchema,
    metadata_json: memoryMetadataJsonSchema,
    memory_date: z.string().regex(dateRegex),
    occurred_at: isoTimestampSchema,
    resolved_at: isoTimestampSchema.nullable(),
    version: z.number().int().min(1),
    created_at: isoTimestampSchema,
    updated_at: isoTimestampSchema,
    deleted_at: isoTimestampSchema.nullable(),
  })
  .superRefine((val, ctx) => {
    validateMemoryKindStatusConsistency(val.kind, val.status, val.resolved_at, ctx, true);
    if (val.kind === 'resource' && !val.resource_url && val.body.trim().length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Resource memories require a resource_url or descriptive body.',
        path: ['resource_url'],
      });
    }
  });

function validateMemoryRelationTarget(
  fromMemoryId: string,
  toMemoryId: string | null | undefined,
  toActivityId: string | null | undefined,
  ctx: z.RefinementCtx,
  targetKeys: { toMemory: string; toActivity: string }
): void {
  const hasMemoryTarget = Boolean(toMemoryId);
  const hasActivityTarget = Boolean(toActivityId);
  if (hasMemoryTarget === hasActivityTarget) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Specify exactly one target: either toMemoryId or toActivityId.',
      path: [targetKeys.toMemory],
    });
  }
  if (toMemoryId && toMemoryId === fromMemoryId) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'A memory item cannot relate to itself.',
      path: [targetKeys.toMemory],
    });
  }
}

export const memoryRelationSchema = z
  .object({
    fromMemoryId: z.string().uuid(),
    toMemoryId: z.string().uuid().nullable().optional().default(null),
    toActivityId: z.string().uuid().nullable().optional().default(null),
    relationType: z.enum(MEMORY_RELATION_TYPES),
    note: z.string().trim().max(300, 'Relation note must be 300 characters or fewer.').default(''),
  })
  .superRefine((val, ctx) => {
    validateMemoryRelationTarget(val.fromMemoryId, val.toMemoryId, val.toActivityId, ctx, {
      toMemory: 'toMemoryId',
      toActivity: 'toActivityId',
    });
  });

export const memoryRelationRecordSchema = z
  .object({
    id: z.string().uuid(),
    user_id: z.string().uuid(),
    from_memory_id: z.string().uuid(),
    to_memory_id: z.string().uuid().nullable(),
    to_activity_id: z.string().uuid().nullable(),
    relation_type: z.enum(MEMORY_RELATION_TYPES),
    note: z.string().max(300),
    version: z.number().int().min(1),
    created_at: isoTimestampSchema,
    updated_at: isoTimestampSchema,
    deleted_at: isoTimestampSchema.nullable(),
  })
  .superRefine((val, ctx) => {
    validateMemoryRelationTarget(val.from_memory_id, val.to_memory_id, val.to_activity_id, ctx, {
      toMemory: 'to_memory_id',
      toActivity: 'to_activity_id',
    });
  });

export const aiCitationSchema = z.object({
  entity_type: z.enum(AI_CITATION_ENTITY_TYPES),
  entity_id: z.string().uuid(),
  title: z.string().trim().min(1).max(200),
  date_label: z.string().trim().min(1).max(64),
  excerpt: z.string().trim().min(1).max(1000),
});

export const aiCitationsJsonSchema = z.string().superRefine((raw, ctx) => {
  try {
    const parsed = JSON.parse(raw);
    const result = z.array(aiCitationSchema).safeParse(parsed);
    if (!result.success) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: result.error.issues[0]?.message ?? 'Invalid citations JSON array.',
      });
    }
  } catch {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Citations must be a valid JSON array.',
    });
  }
});

export const aiArtifactSchema = z.object({
  projectId: z.string().uuid().nullable().optional().default(null),
  artifactType: z.enum(AI_ARTIFACT_TYPES),
  promptText: z.string().max(2000, 'Prompt text must be 2,000 characters or fewer.').default(''),
  title: z
    .string()
    .trim()
    .min(1, 'Artifact title is required.')
    .max(200, 'Artifact title must be 200 characters or fewer.'),
  content: z
    .string()
    .min(1, 'Artifact content cannot be empty.')
    .max(16000, 'Artifact content must be 16,000 characters or fewer.'),
  citations: z.array(aiCitationSchema).default([]),
  sourceSnapshotAt: isoTimestampSchema,
  provider: z.string().trim().max(64).default(''),
  model: z.string().trim().max(128).default(''),
  status: z.enum(AI_ARTIFACT_STATUSES).default('saved'),
});

export const aiArtifactRecordSchema = z.object({
  id: z.string().uuid(),
  user_id: z.string().uuid(),
  project_id: z.string().uuid().nullable(),
  artifact_type: z.enum(AI_ARTIFACT_TYPES),
  prompt_text: z.string().max(2000),
  title: z.string().trim().min(1).max(200),
  content: z.string().max(16000),
  citations_json: aiCitationsJsonSchema,
  source_snapshot_at: isoTimestampSchema,
  provider: z.string().max(64),
  model: z.string().max(128),
  status: z.enum(AI_ARTIFACT_STATUSES),
  version: z.number().int().min(1),
  created_at: isoTimestampSchema,
  updated_at: isoTimestampSchema,
  deleted_at: isoTimestampSchema.nullable(),
});

export type MemorySourceInput = z.infer<typeof memorySourceSchema>;
export type MemoryCaptureFormValues = z.infer<typeof memoryCaptureSchema>;
export type MemoryDraftFormValues = z.infer<typeof memoryDraftSchema>;
export type MemoryUpdateFormValues = z.infer<typeof memoryUpdateSchema>;
export type MemoryRelationInput = z.infer<typeof memoryRelationSchema>;
export type AiArtifactInput = z.infer<typeof aiArtifactSchema>;
