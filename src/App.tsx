import React, { useState, useEffect } from 'react';
import { User, NotificationItem } from './types';
import { api } from './api';
import { Sidebar, type NavTab } from './components/Sidebar';
import { Header } from './components/Header';
import { AuthView } from './components/AuthView';
import { WorkspaceDesigner } from './components/WorkspaceDesigner';
import { WorkspaceDeveloper } from './components/WorkspaceDeveloper';
import { WorkspaceQA } from './components/WorkspaceQA';
import { WorkspaceManager } from './components/WorkspaceManager';
import { MetricsView } from './components/MetricsView';
import { PullRequestsView } from './components/PullRequestsView';
import { KanbanView } from './components/KanbanView';
import { MessagesView } from './components/MessagesView';
import { SystemBackupView } from './components/SystemBackupView';
import { NotificationsDrawer } from './components/NotificationsDrawer';
import { ProfileModal } from './components/ProfileModal';
import { CheckCircle2, Loader2, AlertCircle } from 'lucide-react';

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<NavTab>('workspace');
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [unreadMessagesCount, setUnreadMessagesCount] = useState(0);
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string; actionLabel?: string; onAction?: () => void } | null>(null);
  
  // Theme state: explicitly light by default as requested
  const [isDark, setIsDark] = useState<boolean>(() => {
    return localStorage.getItem('sysops_theme') === 'dark';
  });

  // Drawer and notification states
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);

  // Apply theme to document element
  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('sysops_theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('sysops_theme', 'light');
    }
  }, [isDark]);

  // Check existing session on load
  const checkSession = async () => {
    try {
      setLoading(true);
      const res = await api.checkSession();
      setUser(res.user);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  };

  const loadNotifications = async () => {
    if (!user) return;
    try {
      const data = await api.getNotifications();
      setNotifications(data);
    } catch (err) {
      console.error(err);
    }
  };

  const loadUnreadMessages = async () => {
    if (!user) return;
    try {
      const res = await api.getMessageSummaries();
      setUnreadMessagesCount(res.totalUnread);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    checkSession();
  }, []);

  useEffect(() => {
    if (user) {
      loadNotifications();
      loadUnreadMessages();
      const interval = setInterval(() => {
        loadNotifications();
        loadUnreadMessages();
      }, 10000);
      return () => clearInterval(interval);
    }
  }, [user]);

  const showToast = (
    message: string,
    type: 'success' | 'error' = 'success',
    action?: { label: string; onClick: () => void }
  ) => {
    setToast({
      type,
      message,
      actionLabel: action?.label,
      onAction: action?.onClick,
    });
  };

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

  const handleSignOut = async () => {
    try {
      await api.signOut();
    } catch (err) {
      console.error(err);
    }
    setUser(null);
    setActiveTab('workspace');
    setIsNotificationsOpen(false);
    setIsProfileOpen(false);
    setNotifications([]);
    setUnreadMessagesCount(0);
    setToast(null);
  };

  const handleCreateTaskFromWorkspace = async (title: string, description: string, priority: any = 'medium') => {
    if (!user) return;
    try {
      const created = await api.createTask({
        title,
        description,
        priority,
        status: 'backlog',
        role: user.role,
        assignee: user.username,
      });
      loadNotifications();
      showToast(`Added "${created.title}" (${created.id}) to Task Board`, 'success', {
        label: 'View Board',
        onClick: () => {
          setActiveTab('kanban');
          setToast(null);
        },
      });
    } catch (err: any) {
      console.error(err);
      showToast(err?.message || 'Failed to add task to board.', 'error');
    }
  };

  const handleSubmitPRFromWorkspace = async (title: string, summary: string) => {
    if (!user) return;
    try {
      const created = await api.createPullRequest({
        title,
        summary,
        targetBranch: 'main',
      });
      loadNotifications();
      setActiveTab('pulls');
      showToast(`Submitted proposal ${created.id}: "${created.title}"`, 'success');
    } catch (err: any) {
      console.error(err);
      showToast(err?.message || 'Failed to submit proposal.', 'error');
    }
  };

  const handleOptimisticMarkRead = (id?: string) => {
    setNotifications((prev) =>
      prev.map((n) => (!id || n.id === id ? { ...n, read: true } : n))
    );
  };

  const handleOpenNotifications = async () => {
    setIsNotificationsOpen(true);
    if (notifications.some((n) => !n.read)) {
      handleOptimisticMarkRead();
      try {
        await api.markNotificationRead();
        await loadNotifications();
      } catch (err) {
        console.error(err);
      }
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col items-center justify-center text-slate-500 font-mono text-xs gap-3">
        <Loader2 className="h-6 w-6 animate-spin text-slate-900 dark:text-slate-100" />
        <span>Restoring SysOps session...</span>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthView
        onSuccess={(loggedUser) => {
          setActiveTab('workspace');
          setUser(loggedUser);
        }}
      />
    );
  }

  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex transition-colors">
      
      {/* Clean Sidebar Navigation */}
      <Sidebar
        userRole={user.role}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        unreadMessagesCount={unreadMessagesCount}
        onSignOut={handleSignOut}
        isOpenMobile={isMobileSidebarOpen}
        onCloseMobile={() => setIsMobileSidebarOpen(false)}
      />

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-screen">
        
        {/* Top Context Header */}
        <Header
          user={user}
          activeTab={activeTab}
          onOpenMobileSidebar={() => setIsMobileSidebarOpen(true)}
          onOpenNotifications={handleOpenNotifications}
          onOpenProfile={() => setIsProfileOpen(true)}
          unreadCount={unreadCount}
          isDark={isDark}
          onToggleTheme={() => setIsDark(!isDark)}
        />

        {/* Viewport Canvas */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full">
          
          {/* Workspace Tab */}
          {activeTab === 'workspace' && (
            <div>
              {user.role === 'Designer' && (
                <WorkspaceDesigner
                  user={user}
                  onCreateTask={handleCreateTaskFromWorkspace}
                  onSubmitPR={handleSubmitPRFromWorkspace}
                />
              )}
              {user.role === 'Developer' && (
                <WorkspaceDeveloper
                  user={user}
                  onOpenPRModal={() => setActiveTab('pulls')}
                  onCreateTask={handleCreateTaskFromWorkspace}
                />
              )}
              {user.role === 'QA' && (
                <WorkspaceQA
                  user={user}
                  onCreateTask={handleCreateTaskFromWorkspace}
                />
              )}
              {user.role === 'Manager' && (
                <WorkspaceManager
                  user={user}
                  onCreateTask={handleCreateTaskFromWorkspace}
                />
              )}
            </div>
          )}

          {/* Global Operational Areas */}
          {activeTab === 'metrics' && <MetricsView />}
          {activeTab === 'pulls' && <PullRequestsView user={user} />}
          {activeTab === 'kanban' && <KanbanView user={user} />}
          {activeTab === 'messages' && (
            <MessagesView
              user={user}
              onUnreadCountChange={setUnreadMessagesCount}
            />
          )}
          {activeTab === 'backup' && user.role === 'Manager' && <SystemBackupView />}

        </main>
      </div>

      {/* Slide-over Notifications Drawer */}
      <NotificationsDrawer
        isOpen={isNotificationsOpen}
        onClose={() => setIsNotificationsOpen(false)}
        notifications={notifications}
        onOptimisticMarkRead={handleOptimisticMarkRead}
        onNotificationsUpdated={loadNotifications}
      />

      {/* Profile Settings Modal */}
      <ProfileModal
        isOpen={isProfileOpen}
        user={user}
        onClose={() => setIsProfileOpen(false)}
        onProfileUpdated={(updatedUser) => {
          setUser(updatedUser);
          showToast('Profile updated and saved.', 'success');
        }}
      />

      {/* Action Confirmation Toast */}
      {toast && (
        <div className="fixed bottom-5 right-5 z-50 max-w-md flex items-center gap-3 px-4 py-3 rounded-xl border shadow-lg text-xs transition-all bg-white border-slate-200 text-slate-900 dark:bg-slate-900 dark:border-slate-700 dark:text-slate-100">
          {toast.type === 'success' ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0" />
          )}
          <span className="leading-snug">{toast.message}</span>
          {toast.actionLabel && toast.onAction && (
            <button
              onClick={toast.onAction}
              className="ml-1 px-2.5 py-1 rounded-md bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-semibold whitespace-nowrap hover:opacity-90 transition-opacity"
            >
              {toast.actionLabel}
            </button>
          )}
        </div>
      )}

    </div>
  );
}
