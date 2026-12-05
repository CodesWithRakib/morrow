import {
  manualActivitySchema,
  projectSchema,
  quickNoteSchema,
  signupSchema,
} from '@/domain/schemas';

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
