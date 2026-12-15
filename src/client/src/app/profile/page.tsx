'use client';

import React, { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  KeyRound,
  Loader2,
  LogOut,
  Mail,
  Save,
  ShieldCheck,
  User,
} from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { changePassword, updateProfile } from '@/lib/api/auth';
import { extractApiError } from '@/lib/api/client';

function formatJoinDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString(undefined, {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

export default function ProfilePage() {
  const router = useRouter();
  const { user, token, authReady, refreshUser, signOut } = useAuth();

  // Profile form state
  const [displayName, setDisplayName] = useState('');
  const [bio, setBio] = useState('');
  const [avatarUrl, setAvatarUrl] = useState('');
  const [previewFailed, setPreviewFailed] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileSuccess, setProfileSuccess] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [profileFieldErrors, setProfileFieldErrors] = useState<Record<string, string[] | undefined>>({});

  // Password form state
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordSuccess, setPasswordSuccess] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordFieldErrors, setPasswordFieldErrors] = useState<Record<string, string[] | undefined>>({});

  useEffect(() => {
    if (authReady && !user) {
      router.replace('/login');
    }
  }, [authReady, user, router]);

  useEffect(() => {
    if (!user) return;
    setDisplayName(user.displayName ?? '');
    setBio(user.bio ?? '');
    setAvatarUrl(user.avatarUrl ?? '');
    setPreviewFailed(false);
  }, [user]);

  useEffect(() => {
    setPreviewFailed(false);
  }, [avatarUrl]);

  if (!authReady) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-sm text-slate-500">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        Loading your profile...
      </div>
    );
  }

  if (!user || !token) {
    return null;
  }

  const initials = (displayName.trim() || user.displayName || user.username)
    .trim()
    .slice(0, 2)
    .toUpperCase();
  const trimmedAvatarUrl = avatarUrl.trim();
  const showAvatarImage = Boolean(trimmedAvatarUrl) && !previewFailed;

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    setProfileSuccess(null);
    setProfileError(null);
    setProfileFieldErrors({});

    try {
      await updateProfile(
        {
          displayName: displayName.trim() || null,
          bio: bio.trim() || null,
          avatarUrl: trimmedAvatarUrl || null,
        },
        token,
      );
      await refreshUser();
      setProfileSuccess('Profile updated successfully.');
    } catch (err) {
      const parsed = extractApiError(err);
      setProfileError(parsed.message);
      if (parsed.fieldErrors) setProfileFieldErrors(parsed.fieldErrors);
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordSuccess(null);
    setPasswordError(null);
    setPasswordFieldErrors({});

    if (newPassword !== confirmNewPassword) {
      setPasswordError('New passwords do not match.');
      setPasswordFieldErrors({ confirmNewPassword: ['New passwords do not match.'] });
      return;
    }

    setSavingPassword(true);
    try {
      await changePassword({ currentPassword, newPassword }, token);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPasswordSuccess('Password updated successfully.');
    } catch (err) {
      const parsed = extractApiError(err);
      setPasswordError(parsed.message);
      if (parsed.fieldErrors) setPasswordFieldErrors(parsed.fieldErrors);
    } finally {
      setSavingPassword(false);
    }
  };

  const handleSignOut = () => {
    signOut();
    router.push('/');
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      {/* Header / Account Summary Card */}
      <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            {showAvatarImage ? (
              <img
                src={trimmedAvatarUrl}
                alt={displayName || user.username}
                onError={() => setPreviewFailed(true)}
                className="h-16 w-16 rounded-2xl border border-slate-200 object-cover shadow-xs"
              />
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-600 text-xl font-bold text-white shadow-xs">
                {initials}
              </div>
            )}

            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl font-bold text-slate-900">
                  {user.displayName || user.username}
                </h1>
                {user.role === 'ADMIN' && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    ADMIN
                  </span>
                )}
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <User className="h-3.5 w-3.5" />
                  @{user.username}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Mail className="h-3.5 w-3.5" />
                  {user.email}
                </span>
                <span className="inline-flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5" />
                  Joined {formatJoinDate(user.createdAt)}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleSignOut}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 hover:text-red-600"
          >
            <LogOut className="h-4 w-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Edit Profile Form */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h2 className="text-lg font-bold text-slate-900">Profile Information</h2>
          <p className="mt-1 text-xs text-slate-500">
            Update how your name, bio, and avatar appear across Pollaris.
          </p>

          {profileSuccess && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{profileSuccess}</span>
            </div>
          )}

          {profileError && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{profileError}</span>
            </div>
          )}

          <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
            <div>
              <label htmlFor="profile-display-name" className="block text-sm font-medium text-slate-700">
                Display Name
              </label>
              <input
                id="profile-display-name"
                type="text"
                maxLength={80}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your display name"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
              {profileFieldErrors.displayName?.[0] && (
                <p className="mt-1 text-xs text-red-600">{profileFieldErrors.displayName[0]}</p>
              )}
            </div>

            <div>
              <div className="flex items-center justify-between">
                <label htmlFor="profile-bio" className="block text-sm font-medium text-slate-700">
                  Bio
                </label>
                <span className="text-xs text-slate-400">{bio.length}/300</span>
              </div>
              <textarea
                id="profile-bio"
                rows={4}
                maxLength={300}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Tell the community a little about yourself..."
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
              {profileFieldErrors.bio?.[0] && (
                <p className="mt-1 text-xs text-red-600">{profileFieldErrors.bio[0]}</p>
              )}
            </div>

            <div>
              <label htmlFor="profile-avatar-url" className="block text-sm font-medium text-slate-700">
                Avatar URL
              </label>
              <div className="mt-1.5 flex items-center gap-3">
                {showAvatarImage ? (
                  <img
                    src={trimmedAvatarUrl}
                    alt="Avatar preview"
                    onError={() => setPreviewFailed(true)}
                    className="h-10 w-10 shrink-0 rounded-full border border-slate-200 object-cover"
                  />
                ) : (
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-600 text-xs font-bold text-white">
                    {initials}
                  </div>
                )}
                <input
                  id="profile-avatar-url"
                  type="url"
                  maxLength={255}
                  value={avatarUrl}
                  onChange={(e) => setAvatarUrl(e.target.value)}
                  placeholder="https://example.com/avatar.png"
                  className="w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
                />
              </div>
              <p className="mt-1 text-xs text-slate-400">
                Enter an http:// or https:// image URL, or leave blank to use initials.
              </p>
              {profileFieldErrors.avatarUrl?.[0] && (
                <p className="mt-1 text-xs text-red-600">{profileFieldErrors.avatarUrl[0]}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={savingProfile}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {savingProfile ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              <span>{savingProfile ? 'Saving...' : 'Save Changes'}</span>
            </button>
          </form>
        </section>

        {/* Change Password Form */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex items-center gap-2">
            <KeyRound className="h-5 w-5 text-slate-700" />
            <h2 className="text-lg font-bold text-slate-900">Change Password</h2>
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Keep your account secure with a strong password (at least 8 characters with letters and numbers).
          </p>

          {passwordSuccess && (
            <div className="mt-4 flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs font-medium text-emerald-700">
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{passwordSuccess}</span>
            </div>
          )}

          {passwordError && (
            <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{passwordError}</span>
            </div>
          )}

          <form onSubmit={handleChangePassword} className="mt-5 space-y-4">
            <div>
              <label htmlFor="current-password" className="block text-sm font-medium text-slate-700">
                Current Password
              </label>
              <input
                id="current-password"
                type="password"
                required
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter current password"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
              {passwordFieldErrors.currentPassword?.[0] && (
                <p className="mt-1 text-xs text-red-600">{passwordFieldErrors.currentPassword[0]}</p>
              )}
            </div>

            <div>
              <label htmlFor="new-password" className="block text-sm font-medium text-slate-700">
                New Password
              </label>
              <input
                id="new-password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 8 characters with letters and numbers"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
              {passwordFieldErrors.newPassword?.[0] && (
                <p className="mt-1 text-xs text-red-600">{passwordFieldErrors.newPassword[0]}</p>
              )}
            </div>

            <div>
              <label htmlFor="confirm-new-password" className="block text-sm font-medium text-slate-700">
                Confirm New Password
              </label>
              <input
                id="confirm-new-password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="mt-1.5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-100"
              />
              {passwordFieldErrors.confirmNewPassword?.[0] && (
                <p className="mt-1 text-xs text-red-600">{passwordFieldErrors.confirmNewPassword[0]}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={savingPassword}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {savingPassword ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
              <span>{savingPassword ? 'Updating...' : 'Update Password'}</span>
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
