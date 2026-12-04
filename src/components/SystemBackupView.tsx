import React, { useState, useEffect } from 'react';
import { BackupScope, SystemBackup } from '../types';
import { api } from '../api';
import {
  CheckCircle2,
  Database,
  Download,
  HardDrive,
  Loader2,
  ShieldCheck,
  Trash2,
} from 'lucide-react';

const backupScopeLabels: Record<BackupScope, string> = {
  full: 'Full System Snapshot',
  operational: 'Operational Data',
  team_and_releases: 'Team & Releases',
};

export const SystemBackupView: React.FC = () => {
  const [backups, setBackups] = useState<SystemBackup[]>([]);
  const [loading, setLoading] = useState(true);
  const [backupLabel, setBackupLabel] = useState('Daily Production Snapshot');
  const [backupScope, setBackupScope] = useState<BackupScope>('full');
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [deletingBackupId, setDeletingBackupId] = useState<string | null>(null);
  const [backupSuccess, setBackupSuccess] = useState<string | null>(null);

  const loadBackups = async () => {
    try {
      const data = await api.getBackups();
      setBackups(data);
    } catch (err) {
      console.error('Failed to load backups', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadBackups();
  }, []);

  const handleCreateBackup = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingBackup(true);
    setBackupSuccess(null);

    try {
      const created = await api.createBackup(backupLabel.trim(), backupScope);
      setBackups((prev) => [created, ...prev]);
      setBackupSuccess(
        `Backup ${created.id} ("${created.label}") saved to PostgreSQL (${created.sizeKb} KB).`
      );
    } catch (err: any) {
      alert(err.message || 'Failed to create system backup');
    } finally {
      setCreatingBackup(false);
    }
  };

  const handleDeleteBackup = async (id: string) => {
    setDeletingBackupId(id);
    try {
      await api.deleteBackup(id);
      setBackups((prev) => prev.filter((b) => b.id !== id));
    } catch (err: any) {
      alert(err.message || 'Failed to delete backup');
    } finally {
      setDeletingBackupId(null);
    }
  };

  const formatRecordSummary = (counts: SystemBackup['recordCounts']) => {
    const parts: string[] = [];
    if (counts.users !== undefined) parts.push(`${counts.users} users`);
    if (counts.tasks !== undefined) parts.push(`${counts.tasks} tasks`);
    if (counts.pullRequests !== undefined) parts.push(`${counts.pullRequests} PRs`);
    if (counts.releases !== undefined) parts.push(`${counts.releases} releases`);
    if (counts.messages !== undefined) parts.push(`${counts.messages} msgs`);
    return parts.join(' · ') || 'Snapshot saved';
  };

  const totalSizeKb = backups.reduce((sum, b) => sum + (b.sizeKb || 0), 0);

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-xl p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-purple-600 dark:text-purple-400 font-semibold mb-1">
              <span>MANAGER GOVERNANCE · DATABASE SNAPSHOTS & RECOVERY</span>
            </div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              System Backup
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl leading-relaxed">
              Capture live PostgreSQL snapshots of your team accounts, tasks, pull requests, releases, and messages, and export downloadable JSON backups anytime.
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700 whitespace-nowrap">
              Saved Snapshots: <strong className="text-slate-900 dark:text-white">{backups.length}</strong>
            </span>
          </div>
        </div>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Columns: Create Backup + History */}
        <div className="lg:col-span-2 space-y-6">
          {/* Create Backup Form */}
          <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-xl p-5 shadow-xs">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-1 flex items-center gap-2">
              <Database className="h-4 w-4 text-purple-600 dark:text-purple-400" />
              <span>Create New System Backup</span>
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-4">
              Choose what to include in this snapshot. Password hashes are excluded automatically for security.
            </p>

            {backupSuccess && (
              <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs dark:bg-emerald-950/40 dark:border-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{backupSuccess}</span>
              </div>
            )}

            <form onSubmit={handleCreateBackup} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Backup Label
                  </label>
                  <input
                    type="text"
                    required
                    value={backupLabel}
                    onChange={(e) => setBackupLabel(e.target.value)}
                    placeholder="e.g. Pre-Release v2.2 Snapshot"
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Backup Scope
                  </label>
                  <select
                    value={backupScope}
                    onChange={(e) => setBackupScope(e.target.value as BackupScope)}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="full">Full System Snapshot (All Tables)</option>
                    <option value="operational">Operational Data (Tasks, PRs, Builds, QA)</option>
                    <option value="team_and_releases">Team Roster & Releases Only</option>
                  </select>
                </div>
              </div>

              <button
                type="submit"
                disabled={creatingBackup}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold text-white bg-purple-600 hover:bg-purple-700 rounded-md transition-colors shadow-xs disabled:opacity-50"
              >
                {creatingBackup ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Capturing PostgreSQL Snapshot...</span>
                  </>
                ) : (
                  <>
                    <Database className="h-3.5 w-3.5" />
                    <span>Create System Backup Now</span>
                  </>
                )}
              </button>
            </form>
          </div>

          {/* Saved Backups List */}
          <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-xl p-5 shadow-xs">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-100 dark:border-slate-800">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                Saved Backup Snapshots
              </h2>
              <span className="text-[11px] text-slate-400">
                {loading ? 'Loading...' : `${backups.length} snapshots`}
              </span>
            </div>

            {loading ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Loading saved backups...</span>
              </div>
            ) : backups.length === 0 ? (
              <div className="p-8 text-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-xs text-slate-400">
                No backups captured yet. Click &ldquo;Create System Backup Now&rdquo; above to save your first snapshot.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                {backups.map((b) => (
                  <div
                    key={b.id}
                    className="p-3.5 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-[11px] font-bold text-purple-600 dark:text-purple-400">
                          {b.id}
                        </span>
                        <span className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {b.label}
                        </span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 font-medium">
                          {backupScopeLabels[b.scope]}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {formatRecordSummary(b.recordCounts)} · <span className="font-mono">{b.sizeKb} KB</span>
                      </div>
                      <div className="text-[10px] text-slate-400">
                        Saved by @{b.createdBy} · {new Date(b.createdAt).toLocaleString()}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <a
                        href={`/api/actions/backup/${b.id}/download`}
                        download={`sysops-backup-${b.id}.json`}
                        className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold rounded-md bg-slate-900 hover:bg-slate-800 text-white dark:bg-slate-100 dark:hover:bg-slate-200 dark:text-slate-900 transition-colors whitespace-nowrap"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Download JSON</span>
                      </a>
                      <button
                        type="button"
                        onClick={() => handleDeleteBackup(b.id)}
                        disabled={deletingBackupId === b.id}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors disabled:opacity-40"
                        title="Delete backup"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Storage & Security Summary */}
        <div className="space-y-6">
          <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-xl p-5 shadow-xs space-y-4">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <HardDrive className="h-4 w-4 text-slate-500" />
              <span>Backup Storage Summary</span>
            </h3>
            <div className="space-y-2.5 text-xs">
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500">Database Engine</span>
                <span className="font-semibold text-slate-900 dark:text-slate-200">Neon PostgreSQL</span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500">Total Snapshots</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-200">{backups.length}</span>
              </div>
              <div className="flex items-center justify-between py-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-slate-500">Combined Size</span>
                <span className="font-mono font-semibold text-slate-900 dark:text-slate-200">{totalSizeKb} KB</span>
              </div>
              <div className="flex items-center justify-between py-1.5">
                <span className="text-slate-500">Latest Backup</span>
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  {backups[0] ? backups[0].id : 'None yet'}
                </span>
              </div>
            </div>
          </div>

          <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-xl p-5 shadow-xs space-y-2.5">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <span>Backup Security Policy</span>
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Only verified <strong>Team Managers</strong> can view, trigger, download, or delete system snapshots. User password hashes and salts are automatically stripped from exported JSON backups.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
