import type {
  Project,
  ProjectColorKey,
  ProjectStatus,
  ProjectType,
  ProjectWithStats,
} from '@/domain/entities';
import { getDatabase } from '@/infrastructure/sqlite/database';
import { enqueueOutboxMutation } from '@/infrastructure/sqlite/repositories/outboxHelper';
import { AppError } from '@/shared/types/errors';
import { generateUuid } from '@/shared/utils/uuid';

interface ProjectStatsRow extends Project {
  activity_count: number;
  total_duration_seconds: number;
  last_activity_date: string | null;
}

export const projectRepository = {
  async listWithStats(
    userId: string,
    statusFilter?: ProjectStatus | 'all',
    searchQuery?: string
  ): Promise<ProjectWithStats[]> {
    const db = await getDatabase();
    const params: unknown[] = [userId];
    let where = `p.user_id = ? AND p.deleted_at IS NULL`;

    if (statusFilter && statusFilter !== 'all') {
      where += ` AND p.status = ?`;
      params.push(statusFilter);
    }

    if (searchQuery && searchQuery.trim()) {
      where += ` AND (LOWER(p.name) LIKE ? OR LOWER(p.description) LIKE ?)`;
      const term = `%${searchQuery.trim().toLowerCase()}%`;
      params.push(term, term);
    }

    const rows = await db.getAllAsync<ProjectStatsRow>(
      `SELECT p.*,
        COUNT(DISTINCT a.id) AS activity_count,
        COALESCE(SUM(CASE WHEN ts.status = 'completed' AND ts.deleted_at IS NULL THEN ts.duration_seconds ELSE 0 END), 0) AS total_duration_seconds,
        MAX(a.activity_date) AS last_activity_date
       FROM projects p
       LEFT JOIN activities a
         ON a.project_id = p.id AND a.deleted_at IS NULL
       LEFT JOIN time_sessions ts
         ON ts.activity_id = a.id AND ts.deleted_at IS NULL
       WHERE ${where}
       GROUP BY p.id
       ORDER BY p.status ASC, p.updated_at DESC;`,
      ...params
    );

    return rows.map((r) => ({
      ...r,
      activity_count: Number(r.activity_count ?? 0),
      total_duration_seconds: Number(r.total_duration_seconds ?? 0),
      last_activity_date: r.last_activity_date ?? null,
    }));
  },

  async listAll(userId: string): Promise<Project[]> {
    const db = await getDatabase();
    return db.getAllAsync<Project>(
      `SELECT * FROM projects WHERE user_id = ? AND deleted_at IS NULL ORDER BY status ASC, name ASC;`,
      userId
    );
  },

  async getById(userId: string, projectId: string): Promise<ProjectWithStats | null> {
    const db = await getDatabase();
    const row = await db.getFirstAsync<ProjectStatsRow>(
      `SELECT p.*,
        COUNT(DISTINCT a.id) AS activity_count,
        COALESCE(SUM(CASE WHEN ts.status = 'completed' AND ts.deleted_at IS NULL THEN ts.duration_seconds ELSE 0 END), 0) AS total_duration_seconds,
        MAX(a.activity_date) AS last_activity_date
       FROM projects p
       LEFT JOIN activities a
         ON a.project_id = p.id AND a.deleted_at IS NULL
       LEFT JOIN time_sessions ts
         ON ts.activity_id = a.id AND ts.deleted_at IS NULL
       WHERE p.user_id = ? AND p.id = ? AND p.deleted_at IS NULL
       GROUP BY p.id;`,
      userId,
      projectId
    );

    if (!row) return null;
    return {
      ...row,
      activity_count: Number(row.activity_count ?? 0),
      total_duration_seconds: Number(row.total_duration_seconds ?? 0),
      last_activity_date: row.last_activity_date ?? null,
    };
  },

  async create(
    userId: string,
    input: {
      name: string;
      description?: string;
      projectType?: ProjectType;
      color?: ProjectColorKey;
    }
  ): Promise<Project> {
    const now = new Date().toISOString();
    const project: Project = {
      id: generateUuid(),
      user_id: userId,
      name: input.name.trim(),
      description: (input.description ?? '').trim(),
      project_type: input.projectType ?? 'client',
      color: input.color ?? 'olive',
      status: 'active',
      archived_at: null,
      version: 1,
      created_at: now,
      updated_at: now,
      deleted_at: null,
    };

    const db = await getDatabase();
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `INSERT INTO projects (
          id, user_id, name, description, project_type, color, status, archived_at,
          version, created_at, updated_at, deleted_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL);`,
        project.id,
        project.user_id,
        project.name,
        project.description,
        project.project_type,
        project.color,
        project.status,
        project.archived_at,
        project.version,
        project.created_at,
        project.updated_at
      );
      await enqueueOutboxMutation(db, {
        userId,
        entityType: 'projects',
        entityId: project.id,
        operation: 'upsert',
        payload: project,
      });
    });

    return project;
  },

  async update(
    userId: string,
    projectId: string,
    patch: {
      name?: string;
      description?: string;
      projectType?: ProjectType;
      color?: ProjectColorKey;
      status?: ProjectStatus;
    }
  ): Promise<Project> {
    const existing = await this.getById(userId, projectId);
    if (!existing) {
      throw new AppError('RECORD_NOT_FOUND', 'Project could not be found.');
    }

    const now = new Date().toISOString();
    const nextStatus = patch.status ?? existing.status;
    const archivedAt =
      nextStatus === 'archived'
        ? existing.archived_at ?? now
        : null;

    const updated: Project = {
      id: existing.id,
      user_id: existing.user_id,
      name: patch.name !== undefined ? patch.name.trim() : existing.name,
      description: patch.description !== undefined ? patch.description.trim() : existing.description,
      project_type: patch.projectType ?? existing.project_type,
      color: patch.color ?? existing.color,
      status: nextStatus,
      archived_at: archivedAt,
      version: existing.version + 1,
      created_at: existing.created_at,
      updated_at: now,
      deleted_at: null,
    };

    const db = await getDatabase();
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `UPDATE projects SET
          name = ?, description = ?, project_type = ?, color = ?, status = ?,
          archived_at = ?, version = ?, updated_at = ?
         WHERE id = ? AND user_id = ?;`,
        updated.name,
        updated.description,
        updated.project_type,
        updated.color,
        updated.status,
        updated.archived_at,
        updated.version,
        updated.updated_at,
        projectId,
        userId
      );
      await enqueueOutboxMutation(db, {
        userId,
        entityType: 'projects',
        entityId: projectId,
        operation: 'upsert',
        payload: updated,
      });
    });

    return updated;
  },

  async archive(userId: string, projectId: string): Promise<Project> {
    return this.update(userId, projectId, { status: 'archived' });
  },

  async restore(userId: string, projectId: string): Promise<Project> {
    return this.update(userId, projectId, { status: 'active' });
  },

  async deleteIfEmpty(userId: string, projectId: string): Promise<void> {
    const existing = await this.getById(userId, projectId);
    if (!existing) {
      throw new AppError('RECORD_NOT_FOUND', 'Project could not be found.');
    }
    if (existing.activity_count > 0) {
      throw new AppError(
        'PROJECT_HAS_HISTORY',
        'Projects with recorded activities must be archived to preserve your work history.'
      );
    }

    const now = new Date().toISOString();
    const deletedProject: Project = {
      id: existing.id,
      user_id: existing.user_id,
      name: existing.name,
      description: existing.description,
      project_type: existing.project_type,
      color: existing.color,
      status: existing.status,
      archived_at: existing.archived_at,
      version: existing.version + 1,
      created_at: existing.created_at,
      updated_at: now,
      deleted_at: now,
    };

    const db = await getDatabase();
    await db.withTransactionAsync(async () => {
      await db.runAsync(
        `UPDATE projects SET deleted_at = ?, version = ?, updated_at = ?
         WHERE id = ? AND user_id = ?;`,
        now,
        deletedProject.version,
        now,
        projectId,
        userId
      );
      await enqueueOutboxMutation(db, {
        userId,
        entityType: 'projects',
        entityId: projectId,
        operation: 'delete',
        payload: deletedProject,
      });
    });
  },
};
