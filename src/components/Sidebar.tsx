import React from 'react';
import { UserRole } from '../types';
import {
  Activity,
  Database,
  GitPullRequest,
  Kanban,
  LayoutDashboard,
  LogOut,
  MessageSquare,
  X,
} from 'lucide-react';

export type NavTab = 'workspace' | 'metrics' | 'pulls' | 'kanban' | 'messages' | 'backup';

interface SidebarProps {
  userRole: UserRole;
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;
  unreadMessagesCount: number;
  onSignOut: () => void;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  userRole,
  activeTab,
  setActiveTab,
  unreadMessagesCount,
  onSignOut,
  isOpenMobile,
  onCloseMobile,
}) => {
  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ReactNode;
    subtitle: string;
    badge?: number;
  }> = [
    {
      id: 'workspace',
      label: 'My Workspace',
      subtitle: 'Your personal role tools',
      icon: <LayoutDashboard className="h-4 w-4" />,
    },
    {
      id: 'metrics',
      label: 'System Health',
      subtitle: 'Company server speed & load',
      icon: <Activity className="h-4 w-4" />,
    },
    {
      id: 'pulls',
      label: 'Proposed Changes',
      subtitle: 'Review & approve features',
      icon: <GitPullRequest className="h-4 w-4" />,
    },
    {
      id: 'kanban',
      label: 'Task Board',
      subtitle: 'Team project progress',
      icon: <Kanban className="h-4 w-4" />,
    },
    {
      id: 'messages',
      label: 'Messages',
      subtitle: 'Direct & team messenger',
      icon: <MessageSquare className="h-4 w-4" />,
      badge: unreadMessagesCount,
    },
    ...(userRole === 'Manager'
      ? [
          {
            id: 'backup' as NavTab,
            label: 'System Backup',
            subtitle: 'Snapshots & JSON export',
            icon: <Database className="h-4 w-4" />,
          },
        ]
      : []),
  ];

  const handleNavClick = (tab: NavTab) => {
    setActiveTab(tab);
    onCloseMobile();
  };

  const sidebarContent = (
    <aside className="w-64 h-full flex flex-col justify-between bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 transition-colors">
      
      {/* Top Section: Brand & Navigation */}
      <div>
        {/* Brand Header */}
        <div className="h-16 flex items-center justify-between px-5 border-b border-slate-100 dark:border-slate-800/80">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-bold text-sm shadow-xs">
              SO
            </div>
            <div className="flex flex-col">
              <span className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100 leading-tight">
                SysOps Hub
              </span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                Team Workspace
              </span>
            </div>
          </div>

          {/* Mobile close button */}
          <button
            onClick={onCloseMobile}
            className="md:hidden p-1.5 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <div className="p-3 space-y-6">
          <div>
            <div className="px-3 pb-2 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Main Menu
            </div>
            <nav className="space-y-1">
              {navItems.map((item) => {
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => handleNavClick(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs transition-all text-left group ${
                      isActive
                        ? 'bg-slate-900 text-white font-semibold shadow-xs dark:bg-slate-100 dark:text-slate-900'
                        : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800/60 font-medium'
                    }`}
                  >
                    <span className={isActive ? 'text-white dark:text-slate-900' : 'text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-300'}>
                      {item.icon}
                    </span>
                    <div className="flex flex-col flex-1 min-w-0">
                      <span className="leading-tight">{item.label}</span>
                      <span className={`text-[10px] leading-tight truncate ${isActive ? 'text-slate-300 dark:text-slate-600' : 'text-slate-400 dark:text-slate-500'}`}>
                        {item.subtitle}
                      </span>
                    </div>
                    {item.badge && item.badge > 0 ? (
                      <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-indigo-600 px-1.5 text-[10px] font-bold text-white shrink-0">
                        {item.badge}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </nav>
          </div>
        </div>
      </div>

      {/* Bottom Section: Logout Only */}
      <div className="p-3 border-t border-slate-100 dark:border-slate-800/80">
        <button
          onClick={onSignOut}
          className="w-full flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-semibold text-slate-600 hover:text-rose-600 hover:bg-rose-50 border border-slate-200/80 hover:border-rose-200 dark:text-slate-300 dark:border-slate-800 dark:hover:text-rose-400 dark:hover:bg-rose-950/40 dark:hover:border-rose-900/60 transition-colors"
          title="Sign out of account"
        >
          <LogOut className="h-4 w-4" />
          <span>Logout</span>
        </button>
      </div>

    </aside>
  );

  return (
    <>
      {/* Desktop Persistent Sidebar */}
      <div className="hidden md:block shrink-0 sticky top-0 h-screen z-20">
        {sidebarContent}
      </div>

      {/* Mobile Drawer Backdrop & Slide-over */}
      {isOpenMobile && (
        <div className="fixed inset-0 z-50 md:hidden bg-slate-900/50 backdrop-blur-xs flex">
          <div className="relative w-64 max-w-xs h-full shadow-2xl animate-in slide-in-from-left duration-200">
            {sidebarContent}
          </div>
          <div
            className="flex-1 h-full cursor-pointer"
            onClick={onCloseMobile}
          />
        </div>
      )}
    </>
  );
};
