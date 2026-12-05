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
