import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { hasLocalData, register, serverStatus, signIn } from '../app/auth';
import { lastServer } from '../db/account';
import { Button, Card, ErrorNote, Field, Page, Segmented, inputCls } from '../ui/kit';

export default function LoginPage() {
  const nav = useNavigate();
  const [mode, setMode] = useState<'signin' | 'create'>('signin');
  const [server, setServer] = useState(lastServer());
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [invite, setInvite] = useState('');
  const [localData, setLocalData] = useState(false);
  const [moveData, setMoveData] = useState(false);
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    hasLocalData().then(setLocalData);
  }, []);

  // moving this device's data is the natural choice when creating an account, not when signing in
  useEffect(() => setMoveData(mode === 'create' && localData), [mode, localData]);

  useEffect(() => {
    setNeedsSetup(null);
    if (!/^https?:\/\/\S+$/.test(server.trim())) return;
    const t = setTimeout(() => {
      serverStatus(server.trim())
        .then((s) => {
          setNeedsSetup(s.needsSetup);
          if (s.needsSetup) setMode('create');
        })
        .catch(() => setNeedsSetup(null));
    }, 400);
    return () => clearTimeout(t);
  }, [server]);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const s = server.trim();
      if (mode === 'signin') await signIn(s, username.trim(), password, moveData);
      else await register(s, username.trim(), password, invite.trim(), moveData);
      // the app reloads into the account
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  }

  return (
    <Page title="Account" back={() => nav(-1)}>
      <Card>
        <Field label="Server address" hint="It is in the invite you got.">
          <input className={inputCls} inputMode="url" autoCapitalize="off" autoCorrect="off" placeholder="https://" value={server} onChange={(e) => setServer(e.target.value)} />
        </Field>
        {needsSetup && (
          <p className="mb-4 text-sm text-muted">This server has no accounts yet. The first one you create can invite others.</p>
        )}
        <Segmented
          className="mb-3"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'signin', label: 'Sign in' },
            { value: 'create', label: 'Create account' },
          ]}
        />
        <Field label="Username" hint={mode === 'create' ? 'At least 3 characters. Letters, numbers, dot, dash and underscore.' : undefined}>
          <input className={inputCls} autoCapitalize="off" autoCorrect="off" autoComplete="username" value={username} onChange={(e) => setUsername(e.target.value.toLowerCase())} />
        </Field>
        <Field label="Password" hint={mode === 'create' ? 'At least 8 characters.' : undefined}>
          <input type="password" className={inputCls} autoComplete={mode === 'create' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {mode === 'create' && (
          <Field label={needsSetup ? 'Setup code' : 'Invite code'} hint={needsSetup ? 'The SYNC_TOKEN you set on the server.' : 'From the person who invited you.'}>
            <input className={inputCls} autoCapitalize="characters" autoCorrect="off" value={invite} onChange={(e) => setInvite(e.target.value)} />
          </Field>
        )}
        {localData && (
          <label className="mb-4 flex items-start gap-3">
            <input type="checkbox" className="mt-0.5" checked={moveData} onChange={(e) => setMoveData(e.target.checked)} />
            <span>
              Move what is on this device into the account
              <span className="block text-sm text-muted">
                {mode === 'create' ? 'Keeps everything you have logged here.' : 'Only if this data is yours. It replaces older versions in the account.'}
              </span>
            </span>
          </label>
        )}
        <ErrorNote error={error} />
        <Button variant="primary" size="lg" className="w-full" disabled={busy || !server.trim() || !username.trim() || password.length < 1 || (mode === 'create' && !invite.trim())} onClick={submit}>
          {busy ? 'One moment' : mode === 'signin' ? 'Sign in' : 'Create account'}
        </Button>
      </Card>
      <p className="px-1 text-sm text-muted">
        An account keeps your devices in step. Other users never see your data, but the person who runs the server could open its database. The app also works without an account, on this device only.
      </p>
    </Page>
  );
}
