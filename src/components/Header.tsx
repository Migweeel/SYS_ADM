import React from 'react';
import { User, UserRole } from '../types';
import {
  Bell,
  CheckCircle2,
  Clock,
  Menu,
  Moon,
  Pencil,
  Sun,
} from 'lucide-react';
import type { NavTab } from './Sidebar';

interface HeaderProps {
  user: User;
  activeTab: NavTab;
  onOpenMobileSidebar: () => void;
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
  unreadCount: number;
  isDark: boolean;
  onToggleTheme: () => void;
}

const roleFriendlyNames: Record<UserRole, { title: string; color: string }> = {
  Designer: { title: 'Product Designer', color: 'text-indigo-600 dark:text-indigo-400' },
  Developer: { title: 'Software Developer', color: 'text-emerald-600 dark:text-emerald-400' },
  QA: { title: 'Quality Tester', color: 'text-amber-600 dark:text-amber-400' },
  Manager: { title: 'Team Manager', color: 'text-purple-600 dark:text-purple-400' },
};

const tabTitles: Record<NavTab, { title: string; subtitle: string }> = {
  workspace: {
    title: 'My Workspace',
    subtitle: 'Role-based tools and action controls',
  },
  metrics: {
    title: 'System Health',
    subtitle: 'Live company server speed, memory, and loading times',
  },
  pulls: {
    title: 'Proposed Changes',
    subtitle: 'Review and approve new features and updates',
  },
  kanban: {
    title: 'Team Task Board',
    subtitle: 'Organize and track progress across team columns',
  },
  messages: {
    title: 'Team Messages',
    subtitle: 'Direct messages and group chat with all registered teammates',
  },
  backup: {
    title: 'System Backup',
    subtitle: 'Capture PostgreSQL snapshots and download JSON backups',
  },
};

export const Header: React.FC<HeaderProps> = ({
  user,
  activeTab,
  onOpenMobileSidebar,
  onOpenNotifications,
  onOpenProfile,
  unreadCount,
  isDark,
  onToggleTheme,
}) => {
  const currentTab = tabTitles[activeTab];
  const roleInfo = roleFriendlyNames[user.role];

  return (
    <header className="sticky top-0 z-10 w-full h-16 border-b border-slate-200 bg-white/95 backdrop-blur-xs dark:border-slate-800 dark:bg-slate-900/95 transition-colors">
      <div className="h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
        
        {/* Left: Mobile Menu Toggle + Breadcrumbs */}
        <div className="flex items-center gap-3 min-w-0">
          <button
            onClick={onOpenMobileSidebar}
            className="md:hidden p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 shrink-0"
            aria-label="Open sidebar menu"
          >
            <Menu className="h-5 w-5" />
          </button>

          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-slate-400 dark:text-slate-500 font-medium truncate">
              <span className="hidden sm:inline">SysOps Hub</span>
              <span className="hidden sm:inline">/</span>
              <span className="text-slate-900 dark:text-slate-100 font-semibold truncate">
                {currentTab.title}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 hidden lg:block truncate">
              {currentTab.subtitle}
            </p>
          </div>
        </div>

        {/* Right: Alerts + Theme + Compact Clickable Profile */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Quick Notifications Button */}
          <button
            onClick={onOpenNotifications}
            className="relative p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 transition-colors"
            title="Team notifications"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute top-1 right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-semibold text-white">
                {unreadCount}
              </span>
            )}
          </button>

          {/* Theme Switcher */}
          <button
            onClick={onToggleTheme}
            className="p-2 text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded-lg dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800 transition-colors"
            title="Toggle light or dark look"
          >
            {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
          </button>

          <div className="h-6 w-px bg-slate-200 dark:bg-slate-800 mx-0.5 hidden sm:block" />

          {/* Compact Clickable Profile Button */}
          <button
            type="button"
            onClick={onOpenProfile}
            title="Click to edit profile, username, password, and photo"
            className="flex items-center gap-2 pl-1.5 pr-2 sm:pr-2.5 py-1 rounded-xl bg-slate-50 hover:bg-slate-100 dark:bg-slate-800/70 dark:hover:bg-slate-800 border border-slate-200/80 hover:border-slate-300 dark:border-slate-700/70 dark:hover:border-slate-600 transition-colors group cursor-pointer max-w-[230px]"
          >
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.name}
                className="h-7 w-7 rounded-lg object-cover shrink-0 border border-slate-200 dark:border-slate-700"
              />
            ) : (
              <div className="h-7 w-7 rounded-lg bg-slate-200 dark:bg-slate-700 flex items-center justify-center font-bold text-xs text-slate-700 dark:text-slate-200 shrink-0">
                {user.name.charAt(0).toUpperCase()}
              </div>
            )}

            <div className="hidden sm:flex flex-col text-left min-w-0">
              <div className="flex items-center gap-1 min-w-0">
                <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate leading-tight">
                  {user.name}
                </span>
                {user.verified ? (
                  <span title="Approved member">
                    <CheckCircle2 className="h-3 w-3 text-emerald-600 shrink-0" />
                  </span>
                ) : (
                  <span title="Waiting for approval">
                    <Clock className="h-3 w-3 text-amber-500 shrink-0" />
                  </span>
                )}
              </div>
              <span className={`text-[10px] font-medium truncate leading-tight ${roleInfo.color}`}>
                {roleInfo.title}
              </span>
            </div>

            <Pencil className="hidden sm:block h-3 w-3 text-slate-400 group-hover:text-slate-700 dark:group-hover:text-slate-200 shrink-0 transition-colors ml-0.5" />
          </button>
        </div>

      </div>
    </header>
  );
};
