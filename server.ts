import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ensureDbReady,
  getPool,
  hashPassword,
  nextSeqId,
  query,
  verifyPassword,
  type StoredUser,
  type UserRole,
} from './db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const app = express();
const PORT = process.env.PORT ? parseInt(process.env.PORT, 10) : 3000;
const IS_PROD = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);

// Trust reverse proxy headers (Render, Vercel, Railway, etc.) for HTTPS detection
app.set('trust proxy', 1);

// Body parsers (2mb limit to support compressed base64 profile photos)
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

// Express 4 async route wrapper so rejected promises always reach the error handler
type AsyncRouteHandler = (req: Request, res: Response, next: NextFunction) => Promise<unknown>;
const asyncHandler = (fn: AsyncRouteHandler) => (req: Request, res: Response, next: NextFunction) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

// Ensure PostgreSQL schema and initial seed data exist before any API request
app.use(
  '/api',
  asyncHandler(async (_req, _res, next) => {
    await ensureDbReady();
    next();
  })
);

// Native cookie parser helper (using Node built-ins)
function parseCookies(req: Request): Record<string, string> {
  const list: Record<string, string> = {};
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    cookieHeader.split(';').forEach((cookie) => {
      const parts = cookie.split('=');
      const name = parts.shift()?.trim();
      if (name) {
        list[name] = decodeURIComponent(parts.join('='));
      }
    });
  }
  return list;
}

function setSessionCookie(req: Request, res: Response, token: string, maxAgeSeconds: number) {
  const isHttps =
    IS_PROD || req.secure || req.headers['x-forwarded-proto'] === 'https';
  const secureFlag = isHttps ? '; Secure' : '';
  res.setHeader(
    'Set-Cookie',
    `sysops_session=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAgeSeconds}${secureFlag}`
  );
}

function toIso(val: unknown): string {
  if (val instanceof Date) return val.toISOString();
  return String(val);
}

function sanitizeUser(user: StoredUser) {
  const { salt, passwordHash, ...safe } = user;
  return safe;
}

// Row mappers
function mapUserRow(row: any): StoredUser {
  return {
    id: row.id,
    username: row.username,
    email: row.email ?? null,
    name: row.name,
    role: row.role as UserRole,
    salt: row.salt,
    passwordHash: row.password_hash,
    verified: Boolean(row.verified),
    avatarUrl: row.avatar_url ?? null,
    createdAt: toIso(row.created_at),
  };
}

function mapTaskRow(row: any) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    status: row.status,
    priority: row.priority,
    role: row.role,
    assignee: row.assignee,
    createdBy: row.created_by || 'manager',
    createdByRole: (row.created_by_role || 'Manager') as UserRole,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

function mapMessageRow(row: any) {
  return {
    id: row.id,
    senderId: row.sender_id,
    senderUsername: row.sender_username,
    senderName: row.sender_name,
    senderRole: row.sender_role as UserRole,
    recipientId: row.recipient_id ?? null,
    content: row.content,
    read: Boolean(row.read),
    createdAt: toIso(row.created_at),
  };
}

function mapPRRow(row: any) {
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    role: row.role,
    branch: row.branch,
    targetBranch: row.target_branch,
    status: row.status,
    ciStatus: row.ci_status,
    diffStats: {
      filesChanged: Number(row.files_changed),
      additions: Number(row.additions),
      deletions: Number(row.deletions),
    },
    summary: row.summary,
    createdAt: toIso(row.created_at),
    ...(row.merged_at ? { mergedAt: toIso(row.merged_at) } : {}),
  };
}

function mapBuildRow(row: any) {
  return {
    id: row.id,
    tag: row.tag,
    service: row.service,
    triggeredBy: row.triggered_by,
    status: row.status,
    durationSec: Number(row.duration_sec),
    logs: Array.isArray(row.logs) ? row.logs : [],
    imageDigest: row.image_digest,
    timestamp: toIso(row.timestamp),
  };
}

function mapQARunRow(row: any) {
  return {
    id: row.id,
    suiteName: row.suite_name,
    triggeredBy: row.triggered_by,
    status: row.status,
    totalTests: Number(row.total_tests),
    passedTests: Number(row.passed_tests),
    failedTests: Number(row.failed_tests),
    durationMs: Number(row.duration_ms),
    details: Array.isArray(row.details) ? row.details : [],
    executedAt: toIso(row.executed_at),
  };
}

function mapReleaseRow(row: any) {
  return {
    id: row.id,
    version: row.version,
    environment: row.environment,
    status: row.status,
    ...(row.approved_by ? { approvedBy: row.approved_by } : {}),
    triggeredBy: row.triggered_by,
    commitHash: row.commit_hash,
    timestamp: toIso(row.timestamp),
    notes: row.notes,
  };
}

function mapNotificationRow(row: any) {
  return {
    id: row.id,
    title: row.title,
    message: row.message,
    type: row.type,
    timestamp: toIso(row.timestamp),
    read: Boolean(row.read),
    ...(row.target_role ? { targetRole: row.target_role } : {}),
  };
}

function mapBackupRow(row: any) {
  return {
    id: row.id,
    label: row.label,
    scope: row.scope,
    status: row.status,
    createdBy: row.created_by,
    recordCounts: row.record_counts || {},
    sizeKb: Number(row.size_kb) || 0,
    createdAt: toIso(row.created_at),
  };
}

async function createNotification(input: {
  title: string;
  message: string;
  type: 'info' | 'success' | 'warning' | 'alert';
  targetRole?: UserRole;
}) {
  const id = `notif-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  await query(
    `INSERT INTO notifications (id, title, message, type, timestamp, read, target_role)
     VALUES ($1, $2, $3, $4, NOW(), FALSE, $5)`,
    [id, input.title, input.message, input.type, input.targetRole ?? null]
  );
}

// Authentication helpers backed by PostgreSQL sessions
async function getAuthenticatedUser(req: Request): Promise<StoredUser | null> {
  const cookies = parseCookies(req);
  const sessionToken = cookies['sysops_session'];
  if (!sessionToken) return null;

  const res = await query(
    `SELECT u.id, u.username, u.email, u.name, u.role, u.salt, u.password_hash, u.verified, u.avatar_url, u.created_at, s.expires_at
     FROM sessions s
     INNER JOIN users u ON u.id = s.user_id
     WHERE s.token = $1
     LIMIT 1`,
    [sessionToken]
  );

  if (res.rowCount === 0) return null;

  const row = res.rows[0];
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    await query(`DELETE FROM sessions WHERE token = $1`, [sessionToken]);
    return null;
  }

  return mapUserRow(row);
}

const requireAuth = asyncHandler(async (req, res, next) => {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return res.status(401).json({ error: 'Unauthorized: Session missing or expired' });
  }
  (req as any).user = user;
  next();
});

const VALID_ROLES: UserRole[] = ['Designer', 'Developer', 'QA', 'Manager'];
const VALID_TASK_STATUSES = ['backlog', 'in_progress', 'review', 'done'] as const;
const VALID_TASK_PRIORITIES = ['low', 'medium', 'high', 'critical'] as const;
const VALID_ENVIRONMENTS = ['staging', 'canary', 'production'] as const;

/* ========================================================================== */
/*                             API ROUTE HANDLERS                             */
/* ========================================================================== */

// GET /api/health - Health check & database connectivity probe
app.get(
  '/api/health',
  asyncHandler(async (_req, res) => {
    await query('SELECT 1');
    return res.json({
      status: 'ok',
      database: 'connected',
      timestamp: new Date().toISOString(),
    });
  })
);

// GET /api/auth/me - Restore existing session
app.get(
  '/api/auth/me',
  asyncHandler(async (req, res) => {
    const user = await getAuthenticatedUser(req);
    if (!user) {
      return res.status(401).json({ error: 'Not authenticated' });
    }
    return res.json({ user: sanitizeUser(user) });
  })
);

// POST /api/auth/signin
app.post(
  '/api/auth/signin',
  asyncHandler(async (req, res) => {
    const { username, password, role } = req.body;

    if (!username || !password || !role) {
      return res.status(400).json({ error: 'Username, password, and role are all required.' });
    }

    const userRes = await query(
      `SELECT id, username, email, name, role, salt, password_hash, verified, avatar_url, created_at
       FROM users
       WHERE LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($1)
       LIMIT 1`,
      [String(username).trim()]
    );

    if (userRes.rowCount === 0) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    const user = mapUserRow(userRes.rows[0]);

    // Verify password with salted hash
    if (!verifyPassword(String(password), user.salt, user.passwordHash)) {
      return res.status(401).json({ error: 'Invalid username or password.' });
    }

    // Sign-in requires matching username, password, and role
    if (user.role !== role) {
      return res.status(401).json({
        error: `Role mismatch: This account is registered as '${user.role}', not '${role}'. Please switch to the correct role tab.`,
      });
    }

    // Issue persistent database session token
    const sessionToken = crypto.randomBytes(32).toString('hex');
    const maxAgeSec = 86400; // 24 hours
    const expiresAt = new Date(Date.now() + maxAgeSec * 1000).toISOString();

    await query(
      `INSERT INTO sessions (token, user_id, username, role, created_at, expires_at)
       VALUES ($1, $2, $3, $4, NOW(), $5)`,
      [sessionToken, user.id, user.username, user.role, expiresAt]
    );

    // Opportunistically purge expired sessions
    await query(`DELETE FROM sessions WHERE expires_at <= NOW()`);

    setSessionCookie(req, res, sessionToken, maxAgeSec);

    return res.json({
      user: sanitizeUser(user),
      message: `Welcome back, ${user.name}!`,
    });
  })
);

// POST /api/auth/signup - Self-service signup for Designer, Developer, QA. Manager signup disabled.
app.post(
  '/api/auth/signup',
  asyncHandler(async (req, res) => {
    const { username, email, password, name, role } = req.body;

    if (!username || !email || !password || !name || !role) {
      return res.status(400).json({ error: 'All fields (full name, email, username, password, role) are required.' });
    }

    const cleanUsername = String(username).trim().toLowerCase();
    const cleanEmail = String(email).trim().toLowerCase();
    const cleanName = String(name).trim();

    // Explicit rule: Manager signup is disabled
    if (role === 'Manager') {
      return res.status(403).json({
        error:
          'Self-service signup is disabled for Team Manager. Manager accounts are embedded and provisioned at the server level so managers can verify team members.',
      });
    }

    const signupRoles: UserRole[] = ['Designer', 'Developer', 'QA'];
    if (!signupRoles.includes(role)) {
      return res.status(400).json({ error: 'Invalid role. Must be Designer, Developer, or QA.' });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return res.status(400).json({ error: 'Please enter a valid email address.' });
    }

    if (cleanUsername.length < 3) {
      return res.status(400).json({ error: 'Username must be at least 3 characters.' });
    }

    if (String(password).length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters.' });
    }

    const existing = await query(
      `SELECT username, email FROM users WHERE LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($2) LIMIT 1`,
      [cleanUsername, cleanEmail]
    );

    if (existing.rowCount && existing.rowCount > 0) {
      if (existing.rows[0].email && existing.rows[0].email.toLowerCase() === cleanEmail) {
        return res.status(409).json({ error: 'An account with this email address already exists.' });
      }
      return res.status(409).json({ error: 'Username is already taken. Please choose another.' });
    }

    const salt = crypto.randomBytes(16).toString('hex');
    const passwordHash = hashPassword(String(password), salt);
    const id = `usr_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

    const insertRes = await query(
      `INSERT INTO users (id, username, email, name, role, salt, password_hash, verified, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE, NOW())
       RETURNING id, username, email, name, role, salt, password_hash, verified, avatar_url, created_at`,
      [id, cleanUsername, cleanEmail, cleanName, role, salt, passwordHash]
    );

    const newUser = mapUserRow(insertRes.rows[0]);

    // Automatically sign them in
    const sessionToken = crypto.randomBytes(32).toString('hex');
    const maxAgeSec = 86400;
    const expiresAt = new Date(Date.now() + maxAgeSec * 1000).toISOString();

    await query(
      `INSERT INTO sessions (token, user_id, username, role, created_at, expires_at)
       VALUES ($1, $2, $3, $4, NOW(), $5)`,
      [sessionToken, newUser.id, newUser.username, newUser.role, expiresAt]
    );

    setSessionCookie(req, res, sessionToken, maxAgeSec);

    await createNotification({
      title: 'New Member Registration',
      message: `${newUser.name} registered as a ${newUser.role} (@${newUser.username}). Awaiting manager team verification.`,
      type: 'warning',
      targetRole: 'Manager',
    });

    return res.status(201).json({
      user: sanitizeUser(newUser),
      message: 'Account created successfully.',
    });
  })
);

// POST /api/auth/signout
app.post(
  '/api/auth/signout',
  asyncHandler(async (req, res) => {
    const cookies = parseCookies(req);
    const sessionToken = cookies['sysops_session'];
    if (sessionToken) {
      await query(`DELETE FROM sessions WHERE token = $1`, [sessionToken]);
    }
    setSessionCookie(req, res, '', 0);
    return res.json({ success: true, message: 'Signed out successfully.' });
  })
);

// PATCH /api/profile - Update current user's name, username, email, password, and profile photo
app.patch(
  '/api/profile',
  requireAuth,
  asyncHandler(async (req, res) => {
    const currentUser = (req as any).user as StoredUser;
    const { name, username, email, currentPassword, newPassword, avatarUrl } = req.body;

    let nextName = currentUser.name;
    let nextUsername = currentUser.username;
    let nextEmail = currentUser.email ?? null;
    let nextSalt = currentUser.salt;
    let nextPasswordHash = currentUser.passwordHash;
    let nextAvatarUrl = currentUser.avatarUrl ?? null;

    if (name !== undefined) {
      const cleanName = String(name).trim();
      if (cleanName.length < 2) {
        return res.status(400).json({ error: 'Full name must be at least 2 characters.' });
      }
      if (cleanName.length > 80) {
        return res.status(400).json({ error: 'Full name is too long (max 80 characters).' });
      }
      nextName = cleanName;
    }

    if (email !== undefined) {
      const cleanEmail = String(email).trim().toLowerCase();
      if (!cleanEmail) {
        nextEmail = null;
      } else {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
          return res.status(400).json({ error: 'Please enter a valid email address.' });
        }
        const emailConflict = await query(
          `SELECT id FROM users WHERE LOWER(email) = LOWER($1) AND id != $2 LIMIT 1`,
          [cleanEmail, currentUser.id]
        );
        if (emailConflict.rowCount && emailConflict.rowCount > 0) {
          return res.status(409).json({ error: 'This email address is already in use by another account.' });
        }
        nextEmail = cleanEmail;
      }
    }

    if (username !== undefined) {
      const cleanUsername = String(username).trim().toLowerCase();
      if (cleanUsername.length < 3) {
        return res.status(400).json({ error: 'Username must be at least 3 characters.' });
      }
      if (!/^[a-z0-9._-]+$/.test(cleanUsername)) {
        return res.status(400).json({
          error: 'Username can only contain letters, numbers, dots (.), underscores (_), and hyphens (-).',
        });
      }
      if (cleanUsername !== currentUser.username.toLowerCase()) {
        const conflict = await query(
          `SELECT id FROM users WHERE LOWER(username) = LOWER($1) AND id != $2 LIMIT 1`,
          [cleanUsername, currentUser.id]
        );
        if (conflict.rowCount && conflict.rowCount > 0) {
          return res.status(409).json({ error: 'Username is already taken. Please choose another.' });
        }
      }
      nextUsername = cleanUsername;
    }

    if (newPassword !== undefined && String(newPassword).length > 0) {
      if (!currentPassword) {
        return res.status(400).json({ error: 'Please enter your current password to set a new password.' });
      }
      if (!verifyPassword(String(currentPassword), currentUser.salt, currentUser.passwordHash)) {
        return res.status(400).json({ error: 'Current password is incorrect.' });
      }
      if (String(newPassword).length < 6) {
        return res.status(400).json({ error: 'New password must be at least 6 characters.' });
      }
      nextSalt = crypto.randomBytes(16).toString('hex');
      nextPasswordHash = hashPassword(String(newPassword), nextSalt);
    }

    if (avatarUrl !== undefined) {
      if (avatarUrl === null || avatarUrl === '') {
        nextAvatarUrl = null;
      } else if (typeof avatarUrl === 'string') {
        const isDataImage = /^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(avatarUrl);
        const isHttpsUrl = /^https:\/\/.+/i.test(avatarUrl);
        if (!isDataImage && !isHttpsUrl) {
          return res.status(400).json({ error: 'Profile photo must be a valid image file.' });
        }
        if (avatarUrl.length > 750_000) {
          return res.status(400).json({ error: 'Profile photo is too large. Please choose a smaller image.' });
        }
        nextAvatarUrl = avatarUrl;
      } else {
        return res.status(400).json({ error: 'Invalid profile photo format.' });
      }
    }

    const oldUsername = currentUser.username;
    const usernameChanged = nextUsername !== oldUsername;
    const nameChanged = nextName !== currentUser.name;

    const client = await getPool().connect();
    try {
      await client.query('BEGIN');

      const updateRes = await client.query(
        `UPDATE users
         SET name = $1, username = $2, email = $3, salt = $4, password_hash = $5, avatar_url = $6
         WHERE id = $7
         RETURNING id, username, email, name, role, salt, password_hash, verified, avatar_url, created_at`,
        [nextName, nextUsername, nextEmail, nextSalt, nextPasswordHash, nextAvatarUrl, currentUser.id]
      );

      if (usernameChanged) {
        await client.query(`UPDATE sessions SET username = $1 WHERE user_id = $2`, [nextUsername, currentUser.id]);
        await client.query(`UPDATE tasks SET assignee = $1 WHERE assignee = $2`, [nextUsername, oldUsername]);
        await client.query(`UPDATE tasks SET created_by = $1 WHERE created_by = $2`, [nextUsername, oldUsername]);
        await client.query(`UPDATE pull_requests SET author = $1 WHERE author = $2`, [nextUsername, oldUsername]);
        await client.query(`UPDATE docker_builds SET triggered_by = $1 WHERE triggered_by = $2`, [nextUsername, oldUsername]);
        await client.query(`UPDATE qa_runs SET triggered_by = $1 WHERE triggered_by = $2`, [nextUsername, oldUsername]);
        await client.query(`UPDATE releases SET triggered_by = $1 WHERE triggered_by = $2`, [nextUsername, oldUsername]);
        await client.query(`UPDATE releases SET approved_by = $1 WHERE approved_by = $2`, [nextUsername, oldUsername]);
        await client.query(`UPDATE system_backups SET created_by = $1 WHERE created_by = $2`, [nextUsername, oldUsername]);
        await client.query(`UPDATE messages SET sender_username = $1 WHERE sender_id = $2`, [nextUsername, currentUser.id]);
      }

      if (nameChanged) {
        await client.query(`UPDATE messages SET sender_name = $1 WHERE sender_id = $2`, [nextName, currentUser.id]);
      }

      await client.query('COMMIT');

      const updatedUser = mapUserRow(updateRes.rows[0]);
      return res.json({
        user: sanitizeUser(updatedUser),
        message: 'Profile updated successfully.',
      });
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  })
);

// GET /api/tasks
app.get(
  '/api/tasks',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { role, status } = req.query;
    const conditions: string[] = [];
    const params: unknown[] = [];

    if (role && typeof role === 'string') {
      params.push(role);
      conditions.push(`role = $${params.length}`);
    }
    if (status && typeof status === 'string') {
      params.push(status);
      conditions.push(`status = $${params.length}`);
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    const result = await query(
      `SELECT id, title, description, status, priority, role, assignee, created_by, created_by_role, created_at, updated_at
       FROM tasks
       ${whereClause}
       ORDER BY created_at DESC`,
      params
    );

    return res.json(result.rows.map(mapTaskRow));
  })
);

// POST /api/tasks
app.post(
  '/api/tasks',
  requireAuth,
  asyncHandler(async (req, res) => {
    const currentUser = (req as any).user as StoredUser;
    const { title, description, status, priority, role, assignee } = req.body;

    if (!title || !String(title).trim()) {
      return res.status(400).json({ error: 'Task title is required.' });
    }

    const taskStatus = status || 'backlog';
    const taskPriority = priority || 'medium';
    const cleanAssignee = String(assignee || currentUser.username).trim();
    const taskRole = role || currentUser.role;

    if (!VALID_TASK_STATUSES.includes(taskStatus)) {
      return res.status(400).json({ error: 'Invalid task status.' });
    }
    if (!VALID_TASK_PRIORITIES.includes(taskPriority)) {
      return res.status(400).json({ error: 'Invalid task priority.' });
    }
    if (!VALID_ROLES.includes(taskRole)) {
      return res.status(400).json({ error: 'Invalid task role.' });
    }

    const id = await nextSeqId('task_id_seq', 'TSK');
    const result = await query(
      `INSERT INTO tasks (id, title, description, status, priority, role, assignee, created_by, created_by_role, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW(), NOW())
       RETURNING id, title, description, status, priority, role, assignee, created_by, created_by_role, created_at, updated_at`,
      [
        id,
        String(title).trim(),
        String(description || '').trim(),
        taskStatus,
        taskPriority,
        taskRole,
        cleanAssignee,
        currentUser.username,
        currentUser.role,
      ]
    );

    const newTask = mapTaskRow(result.rows[0]);

    await createNotification({
      title: 'Task Assigned',
      message: `[${newTask.id}] @${newTask.createdBy} → @${newTask.assignee}: "${newTask.title}"`,
      type: 'info',
    });

    return res.status(201).json(newTask);
  })
);

// PATCH /api/tasks/:id
app.patch(
  '/api/tasks/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { status, priority, title, description, assignee, role } = req.body;

    const updates: string[] = [];
    const params: unknown[] = [];

    if (status !== undefined) {
      if (!VALID_TASK_STATUSES.includes(status)) {
        return res.status(400).json({ error: 'Invalid task status.' });
      }
      params.push(status);
      updates.push(`status = $${params.length}`);
    }
    if (priority !== undefined) {
      if (!VALID_TASK_PRIORITIES.includes(priority)) {
        return res.status(400).json({ error: 'Invalid task priority.' });
      }
      params.push(priority);
      updates.push(`priority = $${params.length}`);
    }
    if (title !== undefined) {
      const trimmed = String(title).trim();
      if (!trimmed) {
        return res.status(400).json({ error: 'Task title cannot be empty.' });
      }
      params.push(trimmed);
      updates.push(`title = $${params.length}`);
    }
    if (description !== undefined) {
      params.push(String(description).trim());
      updates.push(`description = $${params.length}`);
    }
    if (assignee !== undefined) {
      params.push(String(assignee).trim());
      updates.push(`assignee = $${params.length}`);
    }
    if (role !== undefined) {
      if (!VALID_ROLES.includes(role)) {
        return res.status(400).json({ error: 'Invalid task role.' });
      }
      params.push(role);
      updates.push(`role = $${params.length}`);
    }

    updates.push(`updated_at = NOW()`);
    params.push(id);

    const result = await query(
      `UPDATE tasks
       SET ${updates.join(', ')}
       WHERE id = $${params.length}
       RETURNING id, title, description, status, priority, role, assignee, created_by, created_by_role, created_at, updated_at`,
      params
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Task not found.' });
    }

    return res.json(mapTaskRow(result.rows[0]));
  })
);

// DELETE /api/tasks/:id
app.delete(
  '/api/tasks/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const { id } = req.params;
    const result = await query(`DELETE FROM tasks WHERE id = $1 RETURNING id`, [id]);

    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Task not found.' });
    }

    return res.json({ success: true, message: `Task ${id} deleted.` });
  })
);

// GET /api/metrics - Simulated real-time cluster telemetry
app.get('/api/metrics', requireAuth, (_req, res) => {
  const now = new Date();
  const sec = now.getSeconds();
  const cpuBase = 32 + Math.sin(sec / 10) * 12 + (Math.random() * 4 - 2);
  const memBase = 64 + Math.cos(sec / 15) * 6 + (Math.random() * 2 - 1);
  const diskIo = 18 + Math.sin(sec / 5) * 8 + Math.random() * 3;
  const netMbps = 420 + Math.cos(sec / 8) * 90;
  const latency = 18.4 + Math.abs(Math.sin(sec / 7)) * 14.2;
  const errorRate = 0.04 + (Math.random() < 0.2 ? Math.random() * 0.12 : 0);

  const history = Array.from({ length: 12 }).map((_, i) => {
    const pastSec = (sec - (11 - i) * 5 + 60) % 60;
    return {
      time: new Date(now.getTime() - (11 - i) * 5000).toLocaleTimeString([], {
        hour12: false,
        minute: '2-digit',
        second: '2-digit',
      }),
      cpu: Math.max(10, Math.min(95, Math.round((32 + Math.sin(pastSec / 10) * 12 + (i % 3)) * 10) / 10)),
      latency: Math.max(8, Math.round((18.4 + Math.abs(Math.sin(pastSec / 7)) * 14.2) * 10) / 10),
      memory: Math.max(40, Math.round((64 + Math.cos(pastSec / 15) * 6) * 10) / 10),
    };
  });

  return res.json({
    current: {
      timestamp: now.toISOString(),
      cpuUsagePercent: Math.round(cpuBase * 10) / 10,
      memoryUsagePercent: Math.round(memBase * 10) / 10,
      diskIoPercent: Math.round(diskIo * 10) / 10,
      networkThroughputMbps: Math.round(netMbps * 10) / 10,
      latencyP95Ms: Math.round(latency * 10) / 10,
      errorRatePercent: Math.round(errorRate * 100) / 100,
      activeContainers: 24,
      queuedJobs: Math.floor(2 + (sec % 5)),
    },
    history,
  });
});

// GET /api/pull-requests
app.get(
  '/api/pull-requests',
  requireAuth,
  asyncHandler(async (_req, res) => {
    // Serverless-safe simulated CI completion: any pending PR older than 2s passes CI
    await query(
      `UPDATE pull_requests
       SET ci_status = 'success'
       WHERE ci_status = 'pending'
         AND created_at <= NOW() - INTERVAL '2 seconds'`
    );

    const result = await query(
      `SELECT id, title, author, role, branch, target_branch, status, ci_status,
              files_changed, additions, deletions, summary, created_at, merged_at
       FROM pull_requests
       ORDER BY created_at DESC`
    );

    return res.json(result.rows.map(mapPRRow));
  })
);

// POST /api/pull-requests
app.post(
  '/api/pull-requests',
  requireAuth,
  asyncHandler(async (req, res) => {
    const currentUser = (req as any).user as StoredUser;
    const { title, summary, branch, targetBranch } = req.body;

    if (!title || !String(title).trim()) {
      return res.status(400).json({ error: 'PR title is required.' });
    }

    const cleanTitle = String(title).trim();
    const id = await nextSeqId('pr_id_seq', 'PR');
    const cleanBranch =
      (branch && String(branch).trim()) ||
      `feat/${cleanTitle.toLowerCase().replace(/[^a-z0-9]/g, '-').slice(0, 18)}`;
    const filesChanged = Math.floor(1 + Math.random() * 5);
    const additions = Math.floor(20 + Math.random() * 120);
    const deletions = Math.floor(4 + Math.random() * 30);

    const result = await query(
      `INSERT INTO pull_requests (
         id, title, author, role, branch, target_branch, status, ci_status,
         files_changed, additions, deletions, summary, created_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, 'open', 'pending', $7, $8, $9, $10, NOW())
       RETURNING id, title, author, role, branch, target_branch, status, ci_status,
                 files_changed, additions, deletions, summary, created_at, merged_at`,
      [
        id,
        cleanTitle,
        currentUser.username,
        currentUser.role,
        cleanBranch,
        (targetBranch && String(targetBranch).trim()) || 'main',
        filesChanged,
        additions,
        deletions,
        (summary && String(summary).trim()) || 'Automated SysOps team submission.',
      ]
    );

    const newPR = mapPRRow(result.rows[0]);

    await createNotification({
      title: 'New Pull Request',
      message: `${newPR.id} "${newPR.title}" submitted by @${newPR.author}.`,
      type: 'info',
    });

    return res.status(201).json(newPR);
  })
);

// POST /api/pull-requests/:id/merge
app.post(
  '/api/pull-requests/:id/merge',
  requireAuth,
  asyncHandler(async (req, res) => {
    const currentUser = (req as any).user as StoredUser;
    const { id } = req.params;

    // Developer or Manager can merge
    if (currentUser.role !== 'Developer' && currentUser.role !== 'Manager') {
      return res.status(403).json({ error: 'Only Developer or Manager can merge pull requests.' });
    }

    const existing = await query(`SELECT id, status FROM pull_requests WHERE id = $1 LIMIT 1`, [id]);
    if (existing.rowCount === 0) {
      return res.status(404).json({ error: 'Pull request not found.' });
    }
    if (existing.rows[0].status === 'merged') {
      return res.status(400).json({ error: 'Pull request is already merged.' });
    }

    const updated = await query(
      `UPDATE pull_requests
       SET status = 'merged', ci_status = 'success', merged_at = NOW()
       WHERE id = $1
       RETURNING id, title, author, role, branch, target_branch, status, ci_status,
                 files_changed, additions, deletions, summary, created_at, merged_at`,
      [id]
    );

    const pr = mapPRRow(updated.rows[0]);

    await createNotification({
      title: 'Pull Request Merged',
      message: `${pr.id} merged into ${pr.targetBranch} by @${currentUser.username}.`,
      type: 'success',
    });

    return res.json({ success: true, pullRequest: pr });
  })
);

// POST /api/actions/docker-build - Simulated Docker build persisted in DB
app.post(
  '/api/actions/docker-build',
  requireAuth,
  asyncHandler(async (req, res) => {
    const currentUser = (req as any).user as StoredUser;
    const { service = 'api-gateway', tag = 'latest' } = req.body;

    const cleanService = String(service).trim() || 'api-gateway';
    const cleanTag = String(tag).trim() || 'latest';
    const buildId = await nextSeqId('build_id_seq', 'BLD');
    const duration = Math.floor(18 + Math.random() * 20);
    const digest = `sha256:${crypto.randomBytes(16).toString('hex')}`;
    const fullTag = `sysops/${cleanService}:${cleanTag}`;

    const buildLogs = [
      `[+] Building 1.2s (6/6) FINISHED`,
      ` => [internal] load build definition from Dockerfile`,
      ` => [internal] load .dockerignore`,
      ` => [1/4] FROM node:22-alpine AS runtime`,
      ` => [2/4] WORKDIR /app`,
      ` => [3/4] COPY dist/ ./dist/`,
      ` => [4/4] RUN npm install --omit=dev`,
      ` => exporting to image`,
      ` => => exporting layers`,
      ` => => writing image ${digest}`,
      ` => => naming to ${fullTag}`,
      `Successfully tagged ${fullTag}`,
    ];

    const result = await query(
      `INSERT INTO docker_builds (id, tag, service, triggered_by, status, duration_sec, logs, image_digest, timestamp)
       VALUES ($1, $2, $3, $4, 'success', $5, $6::jsonb, $7, NOW())
       RETURNING id, tag, service, triggered_by, status, duration_sec, logs, image_digest, timestamp`,
      [buildId, fullTag, cleanService, currentUser.username, duration, JSON.stringify(buildLogs), digest]
    );

    const newBuild = mapBuildRow(result.rows[0]);

    await createNotification({
      title: 'Docker Build Succeeded',
      message: `${newBuild.tag} built in ${duration}s by @${currentUser.username}.`,
      type: 'success',
      targetRole: 'Developer',
    });

    return res.status(201).json(newBuild);
  })
);

// GET /api/actions/docker-build
app.get(
  '/api/actions/docker-build',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const result = await query(
      `SELECT id, tag, service, triggered_by, status, duration_sec, logs, image_digest, timestamp
       FROM docker_builds
       ORDER BY timestamp DESC`
    );
    return res.json(result.rows.map(mapBuildRow));
  })
);

// POST /api/actions/qa-run - Simulated QA check persisted in DB
app.post(
  '/api/actions/qa-run',
  requireAuth,
  asyncHandler(async (req, res) => {
    const currentUser = (req as any).user as StoredUser;
    const { suiteName = 'Integration Smoke Suite' } = req.body;
    const cleanSuite = String(suiteName).trim() || 'Integration Smoke Suite';

    const total = 36;
    const failed = Math.random() < 0.15 ? 1 : 0;
    const passed = total - failed;
    const duration = Math.floor(950 + Math.random() * 650);
    const status = failed === 0 ? 'passed' : 'failed';
    const runId = await nextSeqId('qa_id_seq', 'QA');

    const details = [
      'PASS tests/unit/session-validation.spec.ts (112ms)',
      'PASS tests/unit/role-guard.spec.ts (84ms)',
      failed === 0
        ? 'PASS tests/e2e/cluster-failover.spec.ts (410ms)'
        : 'FAIL tests/e2e/cluster-failover.spec.ts (Timeout: 5000ms exceeded)',
      'PASS tests/security/sast-scanner.spec.ts (210ms)',
    ];

    const result = await query(
      `INSERT INTO qa_runs (id, suite_name, triggered_by, status, total_tests, passed_tests, failed_tests, duration_ms, details, executed_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, NOW())
       RETURNING id, suite_name, triggered_by, status, total_tests, passed_tests, failed_tests, duration_ms, details, executed_at`,
      [runId, cleanSuite, currentUser.username, status, total, passed, failed, duration, JSON.stringify(details)]
    );

    const newRun = mapQARunRow(result.rows[0]);

    await createNotification({
      title: `QA Suite ${newRun.status.toUpperCase()}`,
      message: `${cleanSuite}: ${passed}/${total} passed (${duration}ms).`,
      type: newRun.status === 'passed' ? 'success' : 'alert',
      targetRole: 'QA',
    });

    return res.status(201).json(newRun);
  })
);

// GET /api/actions/qa-run
app.get(
  '/api/actions/qa-run',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const result = await query(
      `SELECT id, suite_name, triggered_by, status, total_tests, passed_tests, failed_tests, duration_ms, details, executed_at
       FROM qa_runs
       ORDER BY executed_at DESC`
    );
    return res.json(result.rows.map(mapQARunRow));
  })
);

// POST /api/actions/release - Manager triggered release persisted in DB
app.post(
  '/api/actions/release',
  requireAuth,
  asyncHandler(async (req, res) => {
    const currentUser = (req as any).user as StoredUser;

    if (currentUser.role !== 'Manager') {
      return res.status(403).json({ error: 'Production release actions are restricted to Team Managers.' });
    }

    const { version, environment = 'production', notes } = req.body;
    if (!version || !String(version).trim()) {
      return res.status(400).json({ error: 'Release version tag is required (e.g., v2.15.0).' });
    }

    if (!VALID_ENVIRONMENTS.includes(environment)) {
      return res.status(400).json({ error: 'Invalid environment. Must be staging, canary, or production.' });
    }

    const releaseId = await nextSeqId('release_id_seq', 'REL', 3);
    const commitHash = crypto.randomBytes(4).toString('hex');
    const cleanNotes =
      (notes && String(notes).trim()) || 'Standard scheduled release with verified canary stage.';

    const result = await query(
      `INSERT INTO releases (id, version, environment, status, approved_by, triggered_by, commit_hash, timestamp, notes)
       VALUES ($1, $2, $3, 'healthy', $4, $5, $6, NOW(), $7)
       RETURNING id, version, environment, status, approved_by, triggered_by, commit_hash, timestamp, notes`,
      [releaseId, String(version).trim(), environment, currentUser.username, currentUser.username, commitHash, cleanNotes]
    );

    const newRelease = mapReleaseRow(result.rows[0]);

    await createNotification({
      title: 'Production Release Deployed',
      message: `Release ${newRelease.version} promoted to ${environment} by @${currentUser.username}.`,
      type: 'success',
    });

    return res.status(201).json(newRelease);
  })
);

// GET /api/actions/release
app.get(
  '/api/actions/release',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const result = await query(
      `SELECT id, version, environment, status, approved_by, triggered_by, commit_hash, timestamp, notes
       FROM releases
       ORDER BY timestamp DESC`
    );
    return res.json(result.rows.map(mapReleaseRow));
  })
);

const VALID_BACKUP_SCOPES = ['full', 'operational', 'team_and_releases'] as const;

// GET /api/actions/backup - List saved system backups (Manager only)
app.get(
  '/api/actions/backup',
  requireAuth,
  asyncHandler(async (req, res) => {
    const currentUser = (req as any).user as StoredUser;
    if (currentUser.role !== 'Manager') {
      return res.status(403).json({ error: 'System backup access is restricted to Team Managers.' });
    }

    const result = await query(
      `SELECT id, label, scope, status, created_by, record_counts, size_kb, created_at
       FROM system_backups
       ORDER BY created_at DESC
       LIMIT 25`
    );
    return res.json(result.rows.map(mapBackupRow));
  })
);

// POST /api/actions/backup - Create a real PostgreSQL snapshot backup (Manager only)
app.post(
  '/api/actions/backup',
  requireAuth,
  asyncHandler(async (req, res) => {
    const currentUser = (req as any).user as StoredUser;
    if (currentUser.role !== 'Manager') {
      return res.status(403).json({ error: 'Only Team Managers can trigger system backups.' });
    }

    const { label, scope = 'full' } = req.body;
    if (!VALID_BACKUP_SCOPES.includes(scope)) {
      return res.status(400).json({ error: 'Invalid backup scope.' });
    }

    const cleanLabel =
      (label && String(label).trim()) ||
      `System Backup (${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC)`;

    const snapshot: Record<string, unknown> = {
      exportedAt: new Date().toISOString(),
      exportedBy: currentUser.username,
      scope,
    };
    const recordCounts: Record<string, number> = {};

    if (scope === 'full' || scope === 'team_and_releases') {
      const usersRes = await query(
        `SELECT id, username, email, name, role, verified, created_at FROM users ORDER BY created_at ASC`
      );
      snapshot.users = usersRes.rows;
      recordCounts.users = usersRes.rows.length;

      const relRes = await query(`SELECT * FROM releases ORDER BY timestamp DESC`);
      snapshot.releases = relRes.rows;
      recordCounts.releases = relRes.rows.length;
    }

    if (scope === 'full' || scope === 'operational') {
      const [tasksRes, prsRes, buildsRes, qaRes] = await Promise.all([
        query(`SELECT * FROM tasks ORDER BY created_at DESC`),
        query(`SELECT * FROM pull_requests ORDER BY created_at DESC`),
        query(`SELECT * FROM docker_builds ORDER BY timestamp DESC`),
        query(`SELECT * FROM qa_runs ORDER BY executed_at DESC`),
      ]);
      snapshot.tasks = tasksRes.rows;
      snapshot.pullRequests = prsRes.rows;
      snapshot.dockerBuilds = buildsRes.rows;
      snapshot.qaRuns = qaRes.rows;
      recordCounts.tasks = tasksRes.rows.length;
      recordCounts.pullRequests = prsRes.rows.length;
      recordCounts.dockerBuilds = buildsRes.rows.length;
      recordCounts.qaRuns = qaRes.rows.length;
    }

    if (scope === 'full') {
      const [msgRes, notifRes] = await Promise.all([
        query(`SELECT * FROM messages ORDER BY created_at DESC`),
        query(`SELECT * FROM notifications ORDER BY timestamp DESC`),
      ]);
      snapshot.messages = msgRes.rows;
      snapshot.notifications = notifRes.rows;
      recordCounts.messages = msgRes.rows.length;
      recordCounts.notifications = notifRes.rows.length;
    }

    const snapshotJson = JSON.stringify(snapshot);
    const sizeKb = Math.max(1, Math.ceil(Buffer.byteLength(snapshotJson, 'utf8') / 1024));
    const backupId = await nextSeqId('backup_id_seq', 'BKP');

    const insertRes = await query(
      `INSERT INTO system_backups (id, label, scope, status, created_by, record_counts, size_kb, snapshot, created_at)
       VALUES ($1, $2, $3, 'completed', $4, $5::jsonb, $6, $7::jsonb, NOW())
       RETURNING id, label, scope, status, created_by, record_counts, size_kb, created_at`,
      [backupId, cleanLabel, scope, currentUser.username, JSON.stringify(recordCounts), sizeKb, snapshotJson]
    );

    const created = mapBackupRow(insertRes.rows[0]);

    await createNotification({
      title: 'System Backup Completed',
      message: `Backup ${created.id} ("${created.label}", ${created.sizeKb} KB) saved by @${currentUser.username}.`,
      type: 'success',
      targetRole: 'Manager',
    });

    return res.status(201).json(created);
  })
);

// GET /api/actions/backup/:id/download - Download JSON snapshot (Manager only)
app.get(
  '/api/actions/backup/:id/download',
  requireAuth,
  asyncHandler(async (req, res) => {
    const currentUser = (req as any).user as StoredUser;
    if (currentUser.role !== 'Manager') {
      return res.status(403).json({ error: 'Only Team Managers can download system backups.' });
    }

    const { id } = req.params;
    const result = await query(
      `SELECT id, label, scope, created_by, record_counts, size_kb, snapshot, created_at
       FROM system_backups
       WHERE id = $1
       LIMIT 1`,
      [id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Backup not found.' });
    }

    const row = result.rows[0];
    const exportPayload = {
      backupId: row.id,
      label: row.label,
      scope: row.scope,
      createdBy: row.created_by,
      createdAt: toIso(row.created_at),
      recordCounts: row.record_counts,
      data: row.snapshot,
    };

    const safeFileName = `sysops-backup-${String(row.id).replace(/[^A-Za-z0-9_-]/g, '')}.json`;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${safeFileName}"`);
    return res.send(JSON.stringify(exportPayload, null, 2));
  })
);

// DELETE /api/actions/backup/:id - Delete a saved backup (Manager only)
app.delete(
  '/api/actions/backup/:id',
  requireAuth,
  asyncHandler(async (req, res) => {
    const currentUser = (req as any).user as StoredUser;
    if (currentUser.role !== 'Manager') {
      return res.status(403).json({ error: 'Only Team Managers can delete system backups.' });
    }

    const { id } = req.params;
    const result = await query(`DELETE FROM system_backups WHERE id = $1 RETURNING id`, [id]);
    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Backup not found.' });
    }

    return res.json({ success: true, message: `Backup ${id} deleted.` });
  })
);

// GET /api/team - Team roster & verification status
app.get(
  '/api/team',
  requireAuth,
  asyncHandler(async (_req, res) => {
    const result = await query(
      `SELECT id, username, email, name, role, salt, password_hash, verified, avatar_url, created_at
       FROM users
       ORDER BY created_at ASC`
    );
    return res.json(result.rows.map((row) => sanitizeUser(mapUserRow(row))));
  })
);

// POST /api/team/:id/verify - Manager verifies team member
app.post(
  '/api/team/:id/verify',
  requireAuth,
  asyncHandler(async (req, res) => {
    const currentUser = (req as any).user as StoredUser;

    if (currentUser.role !== 'Manager') {
      return res.status(403).json({ error: 'Only Team Managers can verify team members.' });
    }

    const { id } = req.params;
    const result = await query(
      `UPDATE users
       SET verified = TRUE
       WHERE id = $1
       RETURNING id, username, email, name, role, salt, password_hash, verified, avatar_url, created_at`,
      [id]
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'User not found.' });
    }

    const target = mapUserRow(result.rows[0]);

    await createNotification({
      title: 'Team Member Verified',
      message: `@${target.username} (${target.role}) has been verified by Manager @${currentUser.username}.`,
      type: 'success',
    });

    return res.json({ success: true, user: sanitizeUser(target) });
  })
);

// GET /api/notifications
app.get(
  '/api/notifications',
  requireAuth,
  asyncHandler(async (req, res) => {
    const currentUser = (req as any).user as StoredUser;
    const result = await query(
      `SELECT id, title, message, type, timestamp, read, target_role
       FROM notifications
       WHERE target_role IS NULL OR target_role = $1
       ORDER BY timestamp DESC
       LIMIT 50`,
      [currentUser.role]
    );
    return res.json(result.rows.map(mapNotificationRow));
  })
);

// POST /api/notifications/mark-read
app.post(
  '/api/notifications/mark-read',
  requireAuth,
  asyncHandler(async (req, res) => {
    const currentUser = (req as any).user as StoredUser;
    const { id } = req.body;

    if (id) {
      await query(
        `UPDATE notifications
         SET read = TRUE
         WHERE id = $1 AND (target_role IS NULL OR target_role = $2)`,
        [id, currentUser.role]
      );
    } else {
      await query(
        `UPDATE notifications
         SET read = TRUE
         WHERE target_role IS NULL OR target_role = $1`,
        [currentUser.role]
      );
    }

    return res.json({ success: true });
  })
);

// GET /api/messages/summary - Conversation previews and unread counts for current user
app.get(
  '/api/messages/summary',
  requireAuth,
  asyncHandler(async (req, res) => {
    const currentUser = (req as any).user as StoredUser;

    // Latest message in Team Group Chat
    const teamRes = await query(
      `SELECT content, created_at
       FROM messages
       WHERE recipient_id IS NULL
       ORDER BY created_at DESC
       LIMIT 1`
    );

    // Direct messages involving currentUser, grouped by the other peer
    const dmRes = await query(
      `WITH dm AS (
         SELECT
           CASE WHEN sender_id = $1 THEN recipient_id ELSE sender_id END AS peer_id,
           content,
           created_at,
           (recipient_id = $1 AND read = FALSE) AS is_unread
         FROM messages
         WHERE recipient_id IS NOT NULL
           AND (sender_id = $1 OR recipient_id = $1)
       ),
       latest AS (
         SELECT DISTINCT ON (peer_id)
           peer_id,
           content AS last_message,
           created_at AS last_message_at
         FROM dm
         ORDER BY peer_id, created_at DESC
       ),
       unread AS (
         SELECT peer_id, COUNT(*)::int AS unread_count
         FROM dm
         WHERE is_unread
         GROUP BY peer_id
       )
       SELECT
         l.peer_id,
         l.last_message,
         l.last_message_at,
         COALESCE(u.unread_count, 0) AS unread_count
       FROM latest l
       LEFT JOIN unread u ON u.peer_id = l.peer_id`,
      [currentUser.id]
    );

    const summaries: Array<{
      peerId: string;
      lastMessage?: string;
      lastMessageAt?: string;
      unreadCount: number;
    }> = [
      {
        peerId: 'team',
        ...(teamRes.rowCount && teamRes.rowCount > 0
          ? {
              lastMessage: teamRes.rows[0].content,
              lastMessageAt: toIso(teamRes.rows[0].created_at),
            }
          : {}),
        unreadCount: 0,
      },
      ...dmRes.rows.map((r) => ({
        peerId: r.peer_id,
        lastMessage: r.last_message,
        lastMessageAt: toIso(r.last_message_at),
        unreadCount: Number(r.unread_count) || 0,
      })),
    ];

    const totalUnread = summaries.reduce((sum, item) => sum + item.unreadCount, 0);
    return res.json({ totalUnread, summaries });
  })
);

// GET /api/messages?peerId=team|<userId>
app.get(
  '/api/messages',
  requireAuth,
  asyncHandler(async (req, res) => {
    const currentUser = (req as any).user as StoredUser;
    const peerId = typeof req.query.peerId === 'string' && req.query.peerId.trim() ? req.query.peerId.trim() : 'team';

    if (peerId === 'team') {
      const result = await query(
        `SELECT * FROM (
           SELECT id, sender_id, sender_username, sender_name, sender_role, recipient_id, content, read, created_at
           FROM messages
           WHERE recipient_id IS NULL
           ORDER BY created_at DESC
           LIMIT 100
         ) sub
         ORDER BY created_at ASC`
      );
      return res.json(result.rows.map(mapMessageRow));
    }

    const result = await query(
      `SELECT * FROM (
         SELECT id, sender_id, sender_username, sender_name, sender_role, recipient_id, content, read, created_at
         FROM messages
         WHERE (sender_id = $1 AND recipient_id = $2)
            OR (sender_id = $2 AND recipient_id = $1)
         ORDER BY created_at DESC
         LIMIT 100
       ) sub
       ORDER BY created_at ASC`,
      [currentUser.id, peerId]
    );
    return res.json(result.rows.map(mapMessageRow));
  })
);

// POST /api/messages
app.post(
  '/api/messages',
  requireAuth,
  asyncHandler(async (req, res) => {
    const currentUser = (req as any).user as StoredUser;
    const { recipientId = null, content } = req.body;

    const cleanContent = typeof content === 'string' ? content.trim() : '';
    if (!cleanContent) {
      return res.status(400).json({ error: 'Message content cannot be empty.' });
    }
    if (cleanContent.length > 2000) {
      return res.status(400).json({ error: 'Message is too long (max 2000 characters).' });
    }

    const cleanRecipientId =
      recipientId && recipientId !== 'team' ? String(recipientId).trim() : null;

    if (cleanRecipientId) {
      const targetUser = await query(`SELECT id FROM users WHERE id = $1 LIMIT 1`, [cleanRecipientId]);
      if (targetUser.rowCount === 0) {
        return res.status(404).json({ error: 'Recipient account not found.' });
      }
    }

    const id = `msg-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
    const result = await query(
      `INSERT INTO messages (id, sender_id, sender_username, sender_name, sender_role, recipient_id, content, read, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())
       RETURNING id, sender_id, sender_username, sender_name, sender_role, recipient_id, content, read, created_at`,
      [
        id,
        currentUser.id,
        currentUser.username,
        currentUser.name,
        currentUser.role,
        cleanRecipientId,
        cleanContent,
        cleanRecipientId === null, // group chat messages don't track per-user DM unread
      ]
    );

    return res.status(201).json(mapMessageRow(result.rows[0]));
  })
);

// POST /api/messages/mark-read
app.post(
  '/api/messages/mark-read',
  requireAuth,
  asyncHandler(async (req, res) => {
    const currentUser = (req as any).user as StoredUser;
    const { peerId } = req.body;

    if (peerId && peerId !== 'team') {
      await query(
        `UPDATE messages
         SET read = TRUE
         WHERE sender_id = $1 AND recipient_id = $2 AND read = FALSE`,
        [String(peerId), currentUser.id]
      );
    }

    return res.json({ success: true });
  })
);

// Catch unmatched API routes with JSON 404
app.all('/api/*', (_req, res) => {
  res.status(404).json({ error: 'API route not found' });
});

// Global JSON error handler for API routes
app.use('/api', (err: any, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[API Error]', err);
  const status = err?.status && Number.isInteger(err.status) ? err.status : 500;
  res.status(status).json({
    error: err?.message || 'Internal server error',
  });
});

/* ========================================================================== */
/*                        FRONTEND SERVING & VITE DEV                         */
/* ========================================================================== */

async function startServer() {
  // Initialize PostgreSQL schema & seed data on boot
  await ensureDbReady();

  if (!IS_PROD) {
    // Mount Vite middleware in development
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Serve static files in production
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `[SysOps Team Hub] Server active on http://0.0.0.0:${PORT} (env: ${process.env.NODE_ENV || 'development'}, db: PostgreSQL)`
    );
  });
}

// On Vercel, the Express app is invoked via api/index.ts serverless function
if (!process.env.VERCEL) {
  startServer().catch((err) => {
    console.error('Server failed to start:', err);
    process.exit(1);
  });
}

export default app;
