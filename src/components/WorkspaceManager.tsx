import React, { useState, useEffect } from 'react';
import { BackupScope, ReleasePipeline, SystemBackup, User } from '../types';
import { api } from '../api';
import {
  CheckCircle2,
  Clock,
  Database,
  Download,
  Loader2,
  Rocket,
  Trash2,
  Users,
} from 'lucide-react';

interface WorkspaceManagerProps {
  user: User;
  onCreateTask: (title: string, description: string) => void;
}

const backupScopeLabels: Record<BackupScope, string> = {
  full: 'Full System Snapshot',
  operational: 'Operational Data',
  team_and_releases: 'Team & Releases',
};

export const WorkspaceManager: React.FC<WorkspaceManagerProps> = ({
  user,
  onCreateTask,
}) => {
  const [team, setTeam] = useState<User[]>([]);
  const [releases, setReleases] = useState<ReleasePipeline[]>([]);
  const [backups, setBackups] = useState<SystemBackup[]>([]);
  const [loadingTeam, setLoadingTeam] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);

  // Release form state
  const [version, setVersion] = useState('Version 2.1');
  const [environment, setEnvironment] = useState<'canary' | 'production'>('production');
  const [releaseNotes, setReleaseNotes] = useState('Official team update: includes improved button readability, faster logins, and clean task management.');
  const [deploying, setDeploying] = useState(false);
  const [releaseSuccess, setReleaseSuccess] = useState<string | null>(null);

  // System backup form state
  const [backupLabel, setBackupLabel] = useState('Daily Production Snapshot');
  const [backupScope, setBackupScope] = useState<BackupScope>('full');
  const [creatingBackup, setCreatingBackup] = useState(false);
  const [deletingBackupId, setDeletingBackupId] = useState<string | null>(null);
  const [backupSuccess, setBackupSuccess] = useState<string | null>(null);

  const loadData = async () => {
    setLoadingTeam(true);
    try {
      const [teamData, releaseData, backupData] = await Promise.all([
        api.getTeam(),
        api.getReleases(),
        api.getBackups(),
      ]);
      setTeam(teamData);
      setReleases(releaseData);
      setBackups(backupData);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingTeam(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleVerifyMember = async (targetId: string) => {
    setVerifyingId(targetId);
    try {
      const res = await api.verifyTeamMember(targetId);
      setTeam((prev) =>
        prev.map((m) => (m.id === targetId ? { ...m, verified: true } : m))
      );
    } catch (err) {
      console.error(err);
    } finally {
      setVerifyingId(null);
    }
  };

  const handleTriggerRelease = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!version.trim()) return;

    setDeploying(true);
    setReleaseSuccess(null);

    try {
      const newRelease = await api.triggerRelease(version.trim(), environment, releaseNotes.trim());
      setReleases((prev) => [newRelease, ...prev]);
      setReleaseSuccess(`Update "${newRelease.version}" has been successfully launched!`);
      setVersion('');
      setReleaseNotes('');
    } catch (err: any) {
      alert(err.message || 'Failed to launch update');
    } finally {
      setDeploying(false);
    }
  };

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

  const unverifiedCount = team.filter((m) => !m.verified).length;

  return (
    <div className="space-y-6">
      {/* Workspace Header */}
      <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-xl p-5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-purple-600 dark:text-purple-400 font-semibold mb-1">
              <span>TEAM LEAD · APPROVALS & RELEASES</span>
            </div>
            <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Team Manager Workspace
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-2xl leading-relaxed">
              Review and approve newly registered teammates, supervise team progress, and officially launch new app updates for all users.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 px-3 py-1.5 rounded-md border border-slate-200 dark:border-slate-700">
              Waiting for Approval:{' '}
              <strong className={unverifiedCount > 0 ? 'text-amber-600 dark:text-amber-400 font-bold' : 'text-emerald-600 font-bold'}>
                {unverifiedCount} team members
              </strong>
            </span>
          </div>
        </div>
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* Left 2 Cols: Team Roster & Approvals */}
        <div className="lg:col-span-2 space-y-6">
          
          {/* Team Members List */}
          <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-xl p-5 shadow-xs">
            <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <Users className="h-4 w-4 text-purple-600" />
                  <span>Team Roster & Member Approvals</span>
                </h2>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  As manager, approve new team members so only legitimate teammates can contribute
                </p>
              </div>

              <span className="text-[11px] text-slate-400">
                {team.length} Total Teammates
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-400 uppercase tracking-wider font-semibold">
                    <th className="pb-2">Teammate / Name</th>
                    <th className="pb-2">Team Role</th>
                    <th className="pb-2">Status</th>
                    <th className="pb-2 text-right">Manager Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-[11px]">
                  {team.map((member) => (
                    <tr key={member.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                      <td className="py-2.5">
                        <div className="flex items-center gap-2.5">
                          {member.avatarUrl ? (
                            <img
                              src={member.avatarUrl}
                              alt={member.name}
                              className="h-7 w-7 rounded-full object-cover shrink-0 border border-slate-200 dark:border-slate-700"
                            />
                          ) : (
                            <div className="h-7 w-7 rounded-full bg-slate-200 dark:bg-slate-700 flex items-center justify-center font-bold text-[11px] text-slate-700 dark:text-slate-200 shrink-0">
                              {member.name.charAt(0).toUpperCase()}
                            </div>
                          )}
                          <div>
                            <div className="font-semibold text-slate-900 dark:text-slate-100">
                              {member.name}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              @{member.username}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-2.5">
                        <span className={`px-2 py-0.5 rounded text-[10px] font-semibold ${
                          member.role === 'Manager' ? 'bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-300' :
                          member.role === 'Developer' ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300' :
                          member.role === 'QA' ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300' :
                          'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300'
                        }`}>
                          {member.role === 'QA' ? 'Quality Tester' : member.role === 'Designer' ? 'Product Designer' : member.role === 'Developer' ? 'Software Developer' : 'Team Manager'}
                        </span>
                      </td>
                      <td className="py-2.5">
                        {member.verified ? (
                          <div className="flex items-center gap-1.5 text-emerald-600 dark:text-emerald-400 font-medium">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Approved</span>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 text-amber-600 dark:text-amber-400 font-medium">
                            <Clock className="h-3.5 w-3.5" />
                            <span>Needs Approval</span>
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 text-right">
                        {member.verified ? (
                          <span className="text-slate-400 text-[11px]">Active</span>
                        ) : (
                          <button
                            onClick={() => handleVerifyMember(member.id)}
                            disabled={verifyingId === member.id}
                            className="px-2.5 py-1 text-[11px] font-semibold text-white bg-purple-600 hover:bg-purple-700 rounded transition-colors disabled:opacity-50"
                          >
                            {verifyingId === member.id ? 'Approving...' : 'Approve Teammate'}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Launch Official Update Form */}
          <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-xl p-5 shadow-xs">
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-1 flex items-center gap-2">
              <Rocket className="h-4 w-4 text-purple-600" />
              <span>Launch Official App Update (Manager Only)</span>
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-4">
              When quality testing is complete, make new software changes live for all users
            </p>

            {releaseSuccess && (
              <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs dark:bg-emerald-950/40 dark:border-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{releaseSuccess}</span>
              </div>
            )}

            <form onSubmit={handleTriggerRelease} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Update Name / Version
                  </label>
                  <input
                    type="text"
                    required
                    value={version}
                    onChange={(e) => setVersion(e.target.value)}
                    placeholder="e.g. Version 2.2"
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 font-mono"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Audience
                  </label>
                  <select
                    value={environment}
                    onChange={(e) => setEnvironment(e.target.value as any)}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                  >
                    <option value="production">All Users (100% of people)</option>
                    <option value="canary">Pilot Test Group (10% of users first)</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  What's new in this update?
                </label>
                <textarea
                  rows={2}
                  value={releaseNotes}
                  onChange={(e) => setReleaseNotes(e.target.value)}
                  placeholder="Explain the new features or bug fixes in simple words..."
                  className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <button
                type="submit"
                disabled={deploying}
                className="w-full py-2.5 px-4 text-xs font-semibold text-white bg-purple-600 hover:bg-purple-700 rounded-md transition-colors shadow-xs disabled:opacity-50"
              >
                {deploying ? 'Publishing update to users...' : `Launch Update to ${environment === 'production' ? 'All Users' : 'Test Group'}`}
              </button>
            </form>
          </div>

          {/* System Backup & Snapshot Card */}
          <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-xl p-5 shadow-xs">
            <div className="flex items-center justify-between mb-1">
              <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <Database className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <span>System Backup & Snapshots (Manager Only)</span>
              </h2>
              <span className="text-[11px] text-slate-400">
                {backups.length} Saved
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mb-4">
              Capture a live PostgreSQL snapshot of company users, tasks, pull requests, releases, and messages, and download it as JSON anytime.
            </p>

            {backupSuccess && (
              <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs dark:bg-emerald-950/40 dark:border-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0" />
                <span>{backupSuccess}</span>
              </div>
            )}

            <form onSubmit={handleCreateBackup} className="space-y-3 mb-5">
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
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Backup Scope
                  </label>
                  <select
                    value={backupScope}
                    onChange={(e) => setBackupScope(e.target.value as BackupScope)}
                    className="w-full rounded-md border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100"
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
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-500 rounded-md transition-colors shadow-xs disabled:opacity-50"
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

            {/* Saved Backups List */}
            <div>
              <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300 mb-2">
                Recent System Backups
              </h3>
              {backups.length === 0 ? (
                <div className="p-4 text-center rounded-lg border border-dashed border-slate-200 dark:border-slate-800 text-[11px] text-slate-400">
                  No backups captured yet. Click &ldquo;Create System Backup Now&rdquo; to save a snapshot.
                </div>
              ) : (
                <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                  {backups.map((b) => (
                    <div
                      key={b.id}
                      className="p-3 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-[11px] font-bold text-indigo-600 dark:text-indigo-400">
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
                          className="flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold rounded-md bg-slate-100 hover:bg-slate-200 text-slate-800 dark:bg-slate-800 dark:hover:bg-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 transition-colors whitespace-nowrap"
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

        </div>

        {/* Right Col: Past Updates History */}
        <div className="space-y-6">
          <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-xl p-5 shadow-xs">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3 flex items-center gap-2">
              <Clock className="h-4 w-4 text-slate-500" />
              <span>Update Launch History</span>
            </h3>

            <div className="space-y-3">
              {releases.map((rel) => (
                <div
                  key={rel.id}
                  className="p-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/40 text-xs space-y-1.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-900 dark:text-slate-100">
                      {rel.version}
                    </span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-300 font-semibold uppercase">
                      RUNNING SMOOTHLY
                    </span>
                  </div>

                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    {rel.notes}
                  </p>

                  <div className="pt-1 flex items-center justify-between text-[10px] text-slate-400 border-t border-slate-200/60 dark:border-slate-700/60">
                    <span>Audience: {rel.environment === 'production' ? 'All Users' : 'Test Group'}</span>
                    <span>Approved by @{rel.triggeredBy}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Quick Manager Task */}
          <div className="border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 rounded-xl p-5 shadow-xs">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">
              Add Manager Task to Board
            </h3>
            <div className="space-y-2">
              <button
                onClick={() => onCreateTask('Review team member access and password security', 'Check team member roster to make sure every developer and designer is confirmed.')}
                className="w-full text-left p-2.5 text-xs rounded-lg border border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700 transition-colors bg-slate-50/60 dark:bg-slate-800/30"
              >
                <div className="font-semibold text-slate-800 dark:text-slate-200">
                  + Team Access Audit Task
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Confirm approved teammates
                </div>
              </button>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
};
