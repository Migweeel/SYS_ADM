import React, { useState } from 'react';
import { UserRole } from '../types';
import { api } from '../api';
import {
  AlertCircle,
  ChevronDown,
  Lock,
  Mail,
} from 'lucide-react';

interface AuthViewProps {
  onSuccess: (user: any) => void;
}

const roles: Array<{ key: UserRole; title: string }> = [
  { key: 'Developer', title: 'Software Developer' },
  { key: 'Designer', title: 'Product Designer' },
  { key: 'QA', title: 'Quality Tester' },
  { key: 'Manager', title: 'Team Manager' },
];

export const AuthView: React.FC<AuthViewProps> = ({ onSuccess }) => {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [selectedRole, setSelectedRole] = useState<UserRole>('Developer');

  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const switchMode = (nextMode: 'signin' | 'signup') => {
    setMode(nextMode);
    setError(null);
    if (nextMode === 'signup') {
      setUsername('');
      setEmail('');
      setPassword('');
      if (selectedRole === 'Manager') {
        setSelectedRole('Developer');
      }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (mode === 'signup' && selectedRole === 'Manager') {
      setError(
        'Manager accounts cannot be created by self-signup. Manager accounts are preset by the company so managers can approve their teammates.'
      );
      return;
    }

    if (!username.trim() || !password) {
      setError('Please enter both your username and password.');
      return;
    }

    if (mode === 'signup' && !fullName.trim()) {
      setError('Please provide your full name.');
      return;
    }

    if (mode === 'signup' && !email.trim()) {
      setError('Please enter your email address.');
      return;
    }

    setLoading(true);

    try {
      if (mode === 'signin') {
        const res = await api.signIn(username.trim(), password, selectedRole);
        onSuccess(res.user);
      } else {
        const res = await api.signUp(username.trim(), email.trim(), password, fullName.trim(), selectedRole);
        onSuccess(res.user);
      }
    } catch (err: any) {
      setError(err.message || 'Could not sign in. Please check your username and password.');
    } finally {
      setLoading(false);
    }
  };

  const availableRoles = mode === 'signup' ? roles.filter((r) => r.key !== 'Manager') : roles;

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex flex-col justify-center items-center px-4 py-12 transition-colors">
      {/* Subtle Brand Lockup */}
      <div className="flex items-center justify-center gap-2.5 mb-6">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 font-bold text-sm shadow-xs">
          SO
        </div>
        <span className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100">
          SysOps Team Hub
        </span>
      </div>

      {/* Main Card */}
      <div className="w-full max-w-[460px] bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 shadow-sm p-7 sm:p-9">
        {/* Heading */}
        <div className="mb-6">
          <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {mode === 'signin' ? 'Sign in to your account' : 'Create your account'}
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            {mode === 'signin'
              ? 'Enter your credentials to continue to your workspace.'
              : 'Enter your details to join your team workspace.'}
          </p>
        </div>

        {/* Error Notice Banner */}
        {error && (
          <div className="mb-5 flex items-start gap-2.5 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-800 text-xs dark:bg-rose-950/40 dark:border-rose-900 dark:text-rose-200">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600 dark:text-rose-400 mt-0.5" />
            <div className="leading-relaxed">{error}</div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Role Dropdown */}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Role
            </label>
            <div className="relative">
              <select
                value={selectedRole}
                onChange={(e) => setSelectedRole(e.target.value as UserRole)}
                className="no-native-arrow w-full appearance-none rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 pr-10 text-sm text-slate-900 dark:text-slate-100 focus:border-slate-900 dark:focus:border-slate-200 focus:outline-hidden transition-colors"
              >
                {availableRoles.map((r) => (
                  <option key={r.key} value={r.key}>
                    {r.title}
                  </option>
                ))}
              </select>
              <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-500 dark:text-slate-400" />
            </div>
            {mode === 'signup' && (
              <p className="mt-1.5 text-[11px] text-slate-400 dark:text-slate-500">
                Team Manager accounts are preset by the company.
              </p>
            )}
          </div>

          {/* Full Name & Email (Create Account only) */}
          {mode === 'signup' && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  autoComplete="name"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Enter your full name"
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-slate-900 dark:focus:border-slate-200 focus:outline-hidden transition-colors"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                  Email Address
                </label>
                <div className="relative">
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Enter your email address"
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 pr-10 text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-slate-900 dark:focus:border-slate-200 focus:outline-hidden transition-colors"
                  />
                  <Mail className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                </div>
              </div>
            </>
          )}

          {/* Username */}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              {mode === 'signin' ? 'Username or Email' : 'Username'}
            </label>
            <input
              type="text"
              required
              autoComplete="off"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder={mode === 'signin' ? 'Enter your username or email' : 'Enter your username'}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-slate-900 dark:focus:border-slate-200 focus:outline-hidden transition-colors"
            />
          </div>

          {/* Password */}
          <div>
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
              Password
            </label>
            <div className="relative">
              <input
                type="password"
                required
                autoComplete={mode === 'signup' ? 'new-password' : 'off'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === 'signup' ? 'Create a password (min. 6 chars)' : 'Enter your password'}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-3.5 py-2.5 pr-10 text-sm text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:border-slate-900 dark:focus:border-slate-200 focus:outline-hidden transition-colors"
              />
              <Lock className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
            </div>
          </div>

          {/* Submit Button */}
          <div className="pt-2">
            <button
              type="submit"
              disabled={loading}
              className="w-full flex justify-center py-2.5 px-4 text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors shadow-xs disabled:opacity-50 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200"
            >
              {loading
                ? 'Please wait...'
                : mode === 'signin'
                ? 'Sign In'
                : 'Create Account'}
            </button>
          </div>
        </form>

        {/* Toggle Sign In / Create Account Link */}
        <div className="mt-5 text-center text-xs text-slate-500 dark:text-slate-400">
          {mode === 'signin' ? (
            <>
              Don&apos;t have an account?{' '}
              <button
                type="button"
                onClick={() => switchMode('signup')}
                className="font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 transition-colors"
              >
                Create account
              </button>
            </>
          ) : (
            <>
              Already have an account?{' '}
              <button
                type="button"
                onClick={() => switchMode('signin')}
                className="font-semibold text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 transition-colors"
              >
                Sign in
              </button>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-400 text-center flex items-center justify-center gap-1.5">
          <Lock className="h-3 w-3 shrink-0" />
          <span>Secure password protection · Saved automatically · Private sessions</span>
        </div>
      </div>
    </div>
  );
};
