import crypto from 'node:crypto';
import pg, { type Pool as PoolType, type QueryResult, type QueryResultRow } from 'pg';

const { Pool } = pg;

export type UserRole = 'Designer' | 'Developer' | 'QA' | 'Manager';

export interface StoredUser {
  id: string;
  username: string;
  email?: string | null;
  name: string;
  role: UserRole;
  salt: string;
  passwordHash: string;
  verified: boolean;
  avatarUrl?: string | null;
  createdAt: string;
}

export function hashPassword(password: string, salt: string): string {
  return crypto.scryptSync(password, salt, 64).toString('hex');
}

export function verifyPassword(password: string, salt: string, hash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  const derivedBuf = Buffer.from(derived, 'hex');
  const hashBuf = Buffer.from(hash, 'hex');
  if (derivedBuf.length !== hashBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, hashBuf);
}

let pool: PoolType | null = null;
let initPromise: Promise<void> | null = null;

export function getPool(): PoolType {
  if (pool) return pool;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      'DATABASE_URL environment variable is not set. Please configure a PostgreSQL connection string (e.g. from Neon or Supabase) in your .env file or hosting provider settings.'
    );
  }

  const isLocal =
    connectionString.includes('localhost') ||
    connectionString.includes('127.0.0.1');

  const useSsl =
    process.env.DATABASE_SSL === 'true'
      ? true
      : process.env.DATABASE_SSL === 'false'
      ? false
      : !isLocal;

  pool = new Pool({
    connectionString,
    ssl: useSsl ? { rejectUnauthorized: false } : false,
    max: process.env.VERCEL ? 3 : 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });

  pool.on('error', (err) => {
    console.error('[DB] Unexpected PostgreSQL pool error:', err);
  });

  return pool;
}

export async function query<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params?: unknown[]
): Promise<QueryResult<T>> {
  return getPool().query<T>(text, params);
}

export async function nextSeqId(
  sequenceName: 'task_id_seq' | 'pr_id_seq' | 'build_id_seq' | 'qa_id_seq' | 'release_id_seq' | 'backup_id_seq',
  prefix: string,
  padLength = 0
): Promise<string> {
  const res = await query<{ n: string }>(`SELECT nextval('${sequenceName}') AS n`);
  const num = String(res.rows[0].n);
  const formatted = padLength > 0 ? num.padStart(padLength, '0') : num;
  return `${prefix}-${formatted}`;
}

async function initializeDatabase(): Promise<void> {
  const db = getPool();
  const client = await db.connect();
  let inTx = false;

  try {
    await client.query(`
      CREATE TABLE IF NOT EXISTS app_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT UNIQUE NOT NULL,
        email TEXT,
        name TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('Designer', 'Developer', 'QA', 'Manager')),
        salt TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        verified BOOLEAN NOT NULL DEFAULT FALSE,
        avatar_url TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS email TEXT;
      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON users (LOWER(email)) WHERE email IS NOT NULL;
      UPDATE users SET email = username || '@sysops.company' WHERE email IS NULL AND id IN ('usr_mgr_01', 'usr_designer_01', 'usr_dev_01', 'usr_qa_01');

      CREATE TABLE IF NOT EXISTS sessions (
        token TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        username TEXT NOT NULL,
        role TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        expires_at TIMESTAMPTZ NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
      CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);

      CREATE TABLE IF NOT EXISTS tasks (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'backlog' CHECK (status IN ('backlog', 'in_progress', 'review', 'done')),
        priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'critical')),
        role TEXT NOT NULL CHECK (role IN ('Designer', 'Developer', 'QA', 'Manager')),
        assignee TEXT NOT NULL,
        created_by TEXT NOT NULL DEFAULT 'manager',
        created_by_role TEXT NOT NULL DEFAULT 'Manager',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      ALTER TABLE tasks ADD COLUMN IF NOT EXISTS created_by TEXT;
      ALTER TABLE tasks ADD COLUMN IF NOT EXISTS created_by_role TEXT;
      UPDATE tasks SET created_by = 'manager' WHERE created_by IS NULL;
      UPDATE tasks SET created_by_role = 'Manager' WHERE created_by_role IS NULL;

      CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY,
        sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        sender_username TEXT NOT NULL,
        sender_name TEXT NOT NULL,
        sender_role TEXT NOT NULL,
        recipient_id TEXT REFERENCES users(id) ON DELETE CASCADE,
        content TEXT NOT NULL,
        read BOOLEAN NOT NULL DEFAULT FALSE,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE INDEX IF NOT EXISTS idx_messages_created_at ON messages(created_at);
      CREATE INDEX IF NOT EXISTS idx_messages_recipient_id ON messages(recipient_id);
      CREATE INDEX IF NOT EXISTS idx_messages_sender_id ON messages(sender_id);

      CREATE TABLE IF NOT EXISTS pull_requests (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        author TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('Designer', 'Developer', 'QA', 'Manager')),
        branch TEXT NOT NULL,
        target_branch TEXT NOT NULL DEFAULT 'main',
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'merged', 'closed')),
        ci_status TEXT NOT NULL DEFAULT 'pending' CHECK (ci_status IN ('pending', 'success', 'failed')),
        files_changed INTEGER NOT NULL DEFAULT 1,
        additions INTEGER NOT NULL DEFAULT 0,
        deletions INTEGER NOT NULL DEFAULT 0,
        summary TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        merged_at TIMESTAMPTZ
      );

      CREATE TABLE IF NOT EXISTS docker_builds (
        id TEXT PRIMARY KEY,
        tag TEXT NOT NULL,
        service TEXT NOT NULL,
        triggered_by TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'success' CHECK (status IN ('building', 'success', 'failed')),
        duration_sec INTEGER NOT NULL DEFAULT 0,
        logs JSONB NOT NULL DEFAULT '[]'::jsonb,
        image_digest TEXT NOT NULL,
        timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS qa_runs (
        id TEXT PRIMARY KEY,
        suite_name TEXT NOT NULL,
        triggered_by TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('running', 'passed', 'failed')),
        total_tests INTEGER NOT NULL DEFAULT 0,
        passed_tests INTEGER NOT NULL DEFAULT 0,
        failed_tests INTEGER NOT NULL DEFAULT 0,
        duration_ms INTEGER NOT NULL DEFAULT 0,
        details JSONB NOT NULL DEFAULT '[]'::jsonb,
        executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE TABLE IF NOT EXISTS releases (
        id TEXT PRIMARY KEY,
        version TEXT NOT NULL,
        environment TEXT NOT NULL CHECK (environment IN ('staging', 'canary', 'production')),
        status TEXT NOT NULL DEFAULT 'healthy' CHECK (status IN ('draft', 'deploying', 'healthy', 'rollback')),
        approved_by TEXT,
        triggered_by TEXT NOT NULL,
        commit_hash TEXT NOT NULL,
        timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        notes TEXT NOT NULL DEFAULT ''
      );

      CREATE TABLE IF NOT EXISTS notifications (
        id TEXT PRIMARY KEY,
        title TEXT NOT NULL,
        message TEXT NOT NULL,
        type TEXT NOT NULL DEFAULT 'info' CHECK (type IN ('info', 'success', 'warning', 'alert')),
        timestamp TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        read BOOLEAN NOT NULL DEFAULT FALSE,
        target_role TEXT
      );

      CREATE TABLE IF NOT EXISTS system_backups (
        id TEXT PRIMARY KEY,
        label TEXT NOT NULL,
        scope TEXT NOT NULL DEFAULT 'full' CHECK (scope IN ('full', 'operational', 'team_and_releases')),
        status TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'failed')),
        created_by TEXT NOT NULL,
        record_counts JSONB NOT NULL DEFAULT '{}'::jsonb,
        size_kb INTEGER NOT NULL DEFAULT 0,
        snapshot JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );

      CREATE SEQUENCE IF NOT EXISTS task_id_seq START WITH 106;
      CREATE SEQUENCE IF NOT EXISTS pr_id_seq START WITH 894;
      CREATE SEQUENCE IF NOT EXISTS build_id_seq START WITH 4092;
      CREATE SEQUENCE IF NOT EXISTS qa_id_seq START WITH 505;
      CREATE SEQUENCE IF NOT EXISTS release_id_seq START WITH 92;
      CREATE SEQUENCE IF NOT EXISTS backup_id_seq START WITH 101;
    `);

    // Always ensure the embedded Manager account exists
    const managerUsername = (process.env.MANAGER_USERNAME || 'manager').trim().toLowerCase();
    const managerPassword = process.env.MANAGER_PASSWORD || 'SysOps2026!Manager';

    const existingManager = await client.query(
      `SELECT id FROM users WHERE role = 'Manager' OR username = $1 LIMIT 1`,
      [managerUsername]
    );

    if (existingManager.rowCount === 0) {
      const salt = crypto.randomBytes(16).toString('hex');
      const passwordHash = hashPassword(managerPassword, salt);
      await client.query(
        `INSERT INTO users (id, username, name, role, salt, password_hash, verified, created_at)
         VALUES ($1, $2, $3, 'Manager', $4, $5, TRUE, NOW())
         ON CONFLICT (username) DO NOTHING`,
        ['usr_mgr_01', managerUsername, 'Operations Lead (Manager)', salt, passwordHash]
      );
    }

    // One-time seed of demo accounts and sample operational data
    await client.query('BEGIN');
    inTx = true;
    const seedLock = await client.query(
      `INSERT INTO app_meta (key, value)
       VALUES ('initial_seed_v1', 'true')
       ON CONFLICT (key) DO NOTHING
       RETURNING key`
    );

    if (seedLock.rowCount && seedLock.rowCount > 0) {
      const now = Date.now();

      // Seed demo team accounts
      const demoUsers: Array<{
        id: string;
        username: string;
        name: string;
        role: UserRole;
        pass: string;
        verified: boolean;
      }> = [
        { id: 'usr_designer_01', username: 'designer', name: 'Elena Rostova', role: 'Designer', pass: 'Designer2026!', verified: true },
        { id: 'usr_dev_01', username: 'dev', name: 'Marcus Chen', role: 'Developer', pass: 'DevOps2026!', verified: true },
        { id: 'usr_qa_01', username: 'qa', name: 'Sophia Miller', role: 'QA', pass: 'Quality2026!', verified: true },
      ];

      for (const item of demoUsers) {
        const salt = crypto.randomBytes(16).toString('hex');
        const passwordHash = hashPassword(item.pass, salt);
        await client.query(
          `INSERT INTO users (id, username, name, role, salt, password_hash, verified, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
           ON CONFLICT (username) DO NOTHING`,
          [
            item.id,
            item.username,
            item.name,
            item.role,
            salt,
            passwordHash,
            item.verified,
            new Date(now - 86400000 * 3).toISOString(),
          ]
        );
      }

      // Seed initial tasks
      const seedTasks = [
        {
          id: 'TSK-101',
          title: 'Improve login speed and screen response time',
          description: 'Optimize user session verification so screens load in under a second.',
          status: 'in_progress',
          priority: 'high',
          role: 'Developer',
          assignee: 'dev',
          createdAt: new Date(now - 3600000 * 12).toISOString(),
          updatedAt: new Date(now - 3600000 * 2).toISOString(),
        },
        {
          id: 'TSK-102',
          title: 'Review text readability and color contrast',
          description: 'Ensure dark mode and light mode have high contrast and are easy for everyone to read.',
          status: 'review',
          priority: 'medium',
          role: 'Designer',
          assignee: 'designer',
          createdAt: new Date(now - 3600000 * 24).toISOString(),
          updatedAt: new Date(now - 3600000 * 4).toISOString(),
        },
        {
          id: 'TSK-103',
          title: 'Run automated safety check on mobile screens',
          description: 'Check that buttons, logins, and task cards work properly on phones and tablets.',
          status: 'backlog',
          priority: 'critical',
          role: 'QA',
          assignee: 'qa',
          createdAt: new Date(now - 3600000 * 48).toISOString(),
          updatedAt: new Date(now - 3600000 * 8).toISOString(),
        },
        {
          id: 'TSK-104',
          title: 'Review and approve Version 2.2 update for users',
          description: 'Check team readiness, test results, and approve official app update for all users.',
          status: 'backlog',
          priority: 'high',
          role: 'Manager',
          assignee: 'manager',
          createdAt: new Date(now - 3600000 * 6).toISOString(),
          updatedAt: new Date(now - 3600000 * 1).toISOString(),
        },
        {
          id: 'TSK-105',
          title: 'Update background software dependencies',
          description: 'Upgrade underlying libraries to keep user accounts and passwords safe.',
          status: 'done',
          priority: 'high',
          role: 'Developer',
          assignee: 'dev',
          createdAt: new Date(now - 3600000 * 72).toISOString(),
          updatedAt: new Date(now - 3600000 * 18).toISOString(),
        },
      ];

      for (const t of seedTasks) {
        await client.query(
          `INSERT INTO tasks (id, title, description, status, priority, role, assignee, created_at, updated_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT (id) DO NOTHING`,
          [t.id, t.title, t.description, t.status, t.priority, t.role, t.assignee, t.createdAt, t.updatedAt]
        );
      }

      // Seed initial pull requests
      const seedPRs = [
        {
          id: 'PR-892',
          title: 'Add traffic limiter to prevent app overload',
          author: 'dev',
          role: 'Developer',
          branch: 'feat/traffic-limiter',
          targetBranch: 'main',
          status: 'open',
          ciStatus: 'success',
          filesChanged: 4,
          additions: 182,
          deletions: 24,
          summary: 'Prevents automated spam and heavy traffic from slowing down the app for normal users.',
          createdAt: new Date(now - 3600000 * 5).toISOString(),
          mergedAt: null,
        },
        {
          id: 'PR-890',
          title: 'Update card colors for comfortable readability',
          author: 'designer',
          role: 'Designer',
          branch: 'design/contrast-fix',
          targetBranch: 'main',
          status: 'merged',
          ciStatus: 'success',
          filesChanged: 2,
          additions: 45,
          deletions: 12,
          summary: 'Refined background and text colors to make sure cards and tables are crisp and clear.',
          createdAt: new Date(now - 3600000 * 20).toISOString(),
          mergedAt: new Date(now - 3600000 * 8).toISOString(),
        },
        {
          id: 'PR-893',
          title: 'Add automated tests for session timeouts',
          author: 'qa',
          role: 'QA',
          branch: 'qa/session-tests',
          targetBranch: 'main',
          status: 'open',
          ciStatus: 'success',
          filesChanged: 3,
          additions: 94,
          deletions: 8,
          summary: 'Tests that expired sessions safely return users to the sign-in screen.',
          createdAt: new Date(now - 3600000 * 2).toISOString(),
          mergedAt: null,
        },
      ];

      for (const pr of seedPRs) {
        await client.query(
          `INSERT INTO pull_requests (id, title, author, role, branch, target_branch, status, ci_status, files_changed, additions, deletions, summary, created_at, merged_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
           ON CONFLICT (id) DO NOTHING`,
          [
            pr.id,
            pr.title,
            pr.author,
            pr.role,
            pr.branch,
            pr.targetBranch,
            pr.status,
            pr.ciStatus,
            pr.filesChanged,
            pr.additions,
            pr.deletions,
            pr.summary,
            pr.createdAt,
            pr.mergedAt,
          ]
        );
      }

      // Seed initial docker build
      await client.query(
        `INSERT INTO docker_builds (id, tag, service, triggered_by, status, duration_sec, logs, image_digest, timestamp)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9)
         ON CONFLICT (id) DO NOTHING`,
        [
          'BLD-4091',
          'sysops/api-gateway:v2.14.0-rc1',
          'api-gateway',
          'dev',
          'success',
          38,
          JSON.stringify([
            '[1/6] FROM node:22-alpine AS builder',
            '[2/6] WORKDIR /app && COPY package*.json ./',
            '[3/6] RUN npm ci --omit=dev --ignore-scripts',
            '[4/6] COPY . . && RUN npm run build:ts',
            '[5/6] EXPOSE 3000',
            '[6/6] HEALTHCHECK --interval=30s --timeout=3s CMD curl -f http://localhost:3000/health || exit 1',
            'Successfully built image 9f3e41ab7e20',
            'Tagged sysops/api-gateway:v2.14.0-rc1',
          ]),
          'sha256:9f3e41ab7e208a1c90c74df52b11',
          new Date(now - 3600000 * 3).toISOString(),
        ]
      );

      // Seed initial QA run
      await client.query(
        `INSERT INTO qa_runs (id, suite_name, triggered_by, status, total_tests, passed_tests, failed_tests, duration_ms, details, executed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10)
         ON CONFLICT (id) DO NOTHING`,
        [
          'QA-504',
          'Core API Regression & Contract Suite',
          'qa',
          'passed',
          48,
          48,
          0,
          1420,
          JSON.stringify([
            'PASS src/test/auth.test.ts (4 ms)',
            'PASS src/test/rbac-matrix.test.ts (8 ms)',
            'PASS src/test/session-cookie.test.ts (12 ms)',
            'PASS src/test/tasks-api.test.ts (6 ms)',
            'PASS src/test/gateway-throttling.test.ts (24 ms)',
          ]),
          new Date(now - 3600000 * 2).toISOString(),
        ]
      );

      // Seed initial release
      await client.query(
        `INSERT INTO releases (id, version, environment, status, approved_by, triggered_by, commit_hash, timestamp, notes)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ON CONFLICT (id) DO NOTHING`,
        [
          'REL-091',
          'v2.13.4',
          'production',
          'healthy',
          'manager',
          'manager',
          '8b7e21a',
          new Date(now - 86400000 * 2).toISOString(),
          'Hotfix for connection pool leak under heavy telemetry query spikes.',
        ]
      );

      // Seed initial notifications
      const seedNotifications = [
        {
          id: 'notif-1',
          title: 'Manager Approval Ready',
          message: 'Manager account is active. Check the Team tab to approve any new team members.',
          type: 'info',
          timestamp: new Date(now - 3600000 * 4).toISOString(),
          read: false,
          targetRole: null,
        },
        {
          id: 'notif-2',
          title: 'Safety Check Passed',
          message: 'Proposed change PR-892 passed all automated safety and quality checks.',
          type: 'success',
          timestamp: new Date(now - 3600000 * 2).toISOString(),
          read: false,
          targetRole: 'Developer',
        },
        {
          id: 'notif-3',
          title: 'Quality Check Complete',
          message: 'App Login & Navigation checkup passed 48 out of 48 checks with zero problems.',
          type: 'success',
          timestamp: new Date(now - 3600000 * 1).toISOString(),
          read: false,
          targetRole: 'QA',
        },
      ];

      for (const n of seedNotifications) {
        await client.query(
          `INSERT INTO notifications (id, title, message, type, timestamp, read, target_role)
           VALUES ($1, $2, $3, $4, $5, $6, $7)
           ON CONFLICT (id) DO NOTHING`,
          [n.id, n.title, n.message, n.type, n.timestamp, n.read, n.targetRole]
        );
      }
    }

    // One-time welcome message in Team Group Chat for new or upgraded databases
    const msgSeedLock = await client.query(
      `INSERT INTO app_meta (key, value)
       VALUES ('messages_seed_v1', 'true')
       ON CONFLICT (key) DO NOTHING
       RETURNING key`
    );

    if (msgSeedLock.rowCount && msgSeedLock.rowCount > 0) {
      const mgr = await client.query(
        `SELECT id, username, name, role FROM users WHERE role = 'Manager' ORDER BY created_at ASC LIMIT 1`
      );
      if (mgr.rowCount && mgr.rowCount > 0) {
        const m = mgr.rows[0];
        await client.query(
          `INSERT INTO messages (id, sender_id, sender_username, sender_name, sender_role, recipient_id, content, read, created_at)
           VALUES ($1, $2, $3, $4, $5, NULL, $6, TRUE, NOW())
           ON CONFLICT (id) DO NOTHING`,
          [
            'msg-welcome-1',
            m.id,
            m.username,
            m.name,
            m.role,
            'Welcome to Team Messenger! Use this group chat for company-wide updates, or click any teammate on the left to send a direct message.',
          ]
        );
      }
    }

    await client.query('COMMIT');
    inTx = false;
  } catch (err) {
    if (inTx) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // Ignore rollback errors
      }
    }
    throw err;
  } finally {
    client.release();
  }
}

export async function ensureDbReady(): Promise<void> {
  if (!initPromise) {
    initPromise = initializeDatabase().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
}
