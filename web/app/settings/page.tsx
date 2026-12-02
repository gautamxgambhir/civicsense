'use client';

import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { CommunityLayout } from '@/components/layout/CommunityLayout';
import { useAuth } from '@/components/providers/AuthProvider';
import { ThemeSegmented } from '@/components/providers/ThemeProvider';
import { Field, Spinner } from '@/components/ui/primitives';
import { getSupabase } from '@/lib/supabase/browser';
import { errorMessage } from '@/lib/format';

interface Prefs { status_changes: boolean; comments: boolean; supports: boolean; followed_updates: boolean; authority_updates: boolean }
const PREF_LABELS: [keyof Prefs, string, string][] = [
  ['status_changes', 'Status changes on my reports', 'Acknowledged, in progress, resolved…'],
  ['authority_updates', 'Authority hand-off updates', 'Submission confirmations, reference numbers, official notes'],
  ['comments', 'Comments and replies', 'When someone comments on your report or replies to you'],
  ['supports', 'Support milestones', 'When your report reaches 1, 5, 10, 25… supporters'],
  ['followed_updates', 'Reports I follow', 'Status changes on followed reports'],
];

export default function SettingsPage() {
  const { user, profile, refreshProfile } = useAuth();
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [bio, setBio] = useState('');
  const [city, setCity] = useState('');
  const [prefs, setPrefs] = useState<Prefs | null>(null);
  const [busy, setBusy] = useState(false);
  const [pw, setPw] = useState('');

  useEffect(() => {
    if (!profile) return;
    setDisplayName(profile.display_name);
    setUsername(profile.username);
    setBio(profile.bio);
    setCity(profile.home_city ?? '');
  }, [profile]);

  useEffect(() => {
    if (!user) return;
    getSupabase().from('notification_preferences').select('*').eq('user_id', user.id).maybeSingle().then(({ data }) => {
      setPrefs((data as Prefs | null) ?? { status_changes: true, comments: true, supports: true, followed_updates: true, authority_updates: true });
    });
  }, [user]);

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    if (!user) return;
    if (!/^[a-z0-9_]{3,30}$/.test(username)) return toast.error('Usernames are 3 to 30 characters: lowercase letters, numbers or _.');
    setBusy(true);
    const { error } = await getSupabase().from('profiles').update({ display_name: displayName.trim(), username, bio: bio.trim(), home_city: city.trim() || null }).eq('id', user.id);
    setBusy(false);
    if (error) return toast.error(error.code === '23505' ? 'That username is taken.' : errorMessage(error));
    toast.success('Profile saved');
    refreshProfile();
  }

  async function togglePref(key: keyof Prefs) {
    if (!user || !prefs) return;
    const next = { ...prefs, [key]: !prefs[key] };
    setPrefs(next);
    const { error } = await getSupabase().from('notification_preferences').upsert({ user_id: user.id, ...next, updated_at: new Date().toISOString() });
    if (error) {
      setPrefs(prefs);
      toast.error(errorMessage(error));
    }
  }

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    if (pw.length < 8 || !/[a-zA-Z]/.test(pw) || !/\d/.test(pw)) return toast.error('Use at least 8 characters with letters and numbers.');
    const { error } = await getSupabase().auth.updateUser({ password: pw });
    if (error) return toast.error(errorMessage(error));
    setPw('');
    toast.success('Password updated');
  }

  if (!profile) return <CommunityLayout><Spinner /></CommunityLayout>;

  return (
    <CommunityLayout>
      <h1 className="text-[24px] leading-tight tracking-tight font-bold mb-4">Settings</h1>
      <div className="space-y-4">
        <section className="card p-5 flex flex-wrap items-center justify-between gap-3">
          <div><h2 className="text-[15px] font-semibold">Appearance</h2><p className="text-xs text-text-muted mt-0.5">Choose light, dark, or follow your device.</p></div>
          <ThemeSegmented />
        </section>

        <form onSubmit={saveProfile} className="card p-5 space-y-3">
          <h2 className="text-[15px] font-semibold">Profile</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Display name" htmlFor="dn"><input id="dn" className="input" maxLength={60} value={displayName} onChange={(e) => setDisplayName(e.target.value)} /></Field>
            <Field label="Username" htmlFor="un"><input id="un" className="input" maxLength={30} value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} /></Field>
          </div>
          <Field label="City" htmlFor="city"><input id="city" className="input" maxLength={60} value={city} onChange={(e) => setCity(e.target.value)} /></Field>
          <Field label="Bio" htmlFor="bio" hint={`${bio.length}/280`}><textarea id="bio" className="textarea" rows={2} maxLength={280} value={bio} onChange={(e) => setBio(e.target.value)} /></Field>
          <button className="btn-primary-sm" disabled={busy}>{busy && <Spinner />} Save profile</button>
        </form>

        <section className="card p-5">
          <h2 className="text-[15px] font-semibold mb-3">Notifications</h2>
          {!prefs ? <Spinner /> : (
            <ul className="space-y-3">
              {PREF_LABELS.map(([key, label, hint]) => (
                <li key={key}>
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input type="checkbox" className="mt-1 accent-civic-400" checked={prefs[key]} onChange={() => togglePref(key)} />
                    <span><span className="block text-sm">{label}</span><span className="block text-xs text-text-muted">{hint}</span></span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </section>

        <form onSubmit={changePassword} className="card p-5 space-y-3">
          <h2 className="text-[15px] font-semibold">Account</h2>
          <p className="text-xs text-text-muted">Signed in as {user?.email}</p>
          <Field label="New password" htmlFor="pw"><input id="pw" type="password" autoComplete="new-password" className="input" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
          <button className="btn-outline-sm" disabled={!pw}>Change password</button>
        </form>
      </div>
    </CommunityLayout>
  );
}
