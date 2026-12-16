import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CSV_EXPORTS, exportCsv, exportJson, importJson } from '../app/backup';
import { useAi, useBodyweight, useSettings, useSyncStatus } from '../app/hooks';
import { GROQ_URL, listModels, providerById } from '../ai/provider';
import { num } from '../core/format';
import { formatDuration, parseDuration } from '../core/dates';
import type { AiProviderId, Settings } from '../core/model';
import { proteinTarget } from '../core/rules/nutrition';
import { adminOverview, changePassword, createInvite, deleteAccount, signOut, type AdminOverview } from '../app/auth';
import { currentAccount } from '../db/account';
import { getMeta, patch, setMeta } from '../db/repo';
import { db } from '../db/schema';
import { keyEdited, reconcileVault, unlockVault, type VaultStatus } from '../app/vault';
import { useLiveQuery } from 'dexie-react-hooks';
import { syncNow, workerFetch } from '../db/sync';

const account = currentAccount();
import { Icon } from '../ui/icons';
import { Button, Card, ErrorNote, Field, LiveText, NumInput, Page, Segmented, cx, inputCls } from '../ui/kit';
import { toast } from '../ui/toast';

const SECTIONS: Record<string, string> = { ai: 'Coach and AI', training: 'Training', account: 'Account and sync', devices: 'Health and devices', data: 'Your data', people: 'People' };

export default function SettingsPage() {
  const nav = useNavigate();
  const { section = '' } = useParams();
  const s = useSettings();
  const bw = useBodyweight();
  const sync = useSyncStatus();
  const ai = useAi();
  const set = (c: Partial<Settings>) => patch('settings', 'settings', c);

  if (SECTIONS[section]) {
    return (
      <Page title={SECTIONS[section]} back={() => nav(-1)}>
        {section === 'ai' && <AiSettings s={s} set={set} />}
        {section === 'training' && <TrainingSettings s={s} set={set} />}
        {section === 'account' && <AccountCard />}
        {section === 'devices' && <IntegrationsCard />}
        {section === 'data' && <DataSettings lastExportAt={s.lastExportAt} />}
        {section === 'people' && account?.isAdmin && <AdminCard />}
      </Page>
    );
  }

  const goal = { recomp: 'Build muscle, lose fat', 'lean-bulk': 'Build muscle', cut: 'Lose fat' }[s.goal];
  const rows: { to: string; label: string; detail: string }[] = [
    { to: '/profile', label: 'You', detail: `${goal}, ${proteinTarget(bw, s.proteinGPerKg)} g protein${s.lowSodium ? ', low salt' : ''}` },
    { to: '/settings/ai', label: SECTIONS.ai, detail: !ai ? 'AI is not connected' : PROVIDER_OPTIONS.find((o) => o.value === s.aiProvider)?.label ?? '' },
    { to: '/settings/training', label: SECTIONS.training, detail: `${s.benchmarkKm} km test, ${num(s.stepGoal)} steps` },
    { to: '/settings/devices', label: SECTIONS.devices, detail: 'Apple Health, Withings, Oura' },
    { to: '/settings/account', label: SECTIONS.account, detail: !account ? 'This device only' : sync.state === 'error' || sync.state === 'signed-out' ? 'Needs attention' : account.username },
    { to: '/settings/data', label: SECTIONS.data, detail: s.lastExportAt ? `Backed up ${new Date(s.lastExportAt).toLocaleDateString('en-GB')}` : 'Backup, export, import' },
    ...(account?.isAdmin ? [{ to: '/settings/people', label: SECTIONS.people, detail: 'Invite and manage' }] : []),
  ];
  return (
    <Page title="Settings" back={() => nav(-1)}>
      <Card>
        <ul className="-my-2 divide-y divide-line">
          {rows.map((r) => (
            <li key={r.to}>
              <Link to={r.to} className="flex min-h-15 items-center gap-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="block leading-tight">{r.label}</span>
                  <span className="block text-sm text-muted">{r.detail}</span>
                </span>
                <Icon name="next" className="h-4 w-4 text-faint" />
              </Link>
            </li>
          ))}
        </ul>
      </Card>
      <Card title="Look">
        <Segmented value={s.theme ?? 'system'} onChange={(theme) => set({ theme })} options={[{ value: 'system', label: 'Automatic' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
      </Card>
      <p className="px-1 text-sm text-muted">
        <Link to="/research" className="underline decoration-line underline-offset-4">
          The research behind the advice
        </Link>
      </p>
    </Page>
  );
}

function TrainingSettings({ s, set }: { s: Settings; set: (c: Partial<Settings>) => void }) {
  return (
    <>
      <Card title="Daily targets">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Calories" hint="Empty for none">
            <NumInput value={s.kcalTarget} onChange={(v) => (v === null || v >= 1200) && set({ kcalTarget: v === null ? null : Math.round(v) })} />
          </Field>
          <Field label="Steps">
            <NumInput value={s.stepGoal} onChange={(v) => v && v >= 1000 && set({ stepGoal: Math.round(v) })} />
          </Field>
        </div>
      </Card>
      <Card title="Running test">
        <p className="mb-3 text-sm text-muted">A distance you repeat now and then to see if you're getting faster.</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Distance, km">
            <NumInput value={s.benchmarkKm} onChange={(v) => v && set({ benchmarkKm: v })} />
          </Field>
          <Field label="Goal time" hint="Empty: the next round number">
            <LiveText value={s.benchmarkTargetSec ? formatDuration(s.benchmarkTargetSec) : ''} placeholder="25:00" onCommit={(v) => set({ benchmarkTargetSec: v.trim() ? parseDuration(v) : null })} />
          </Field>
        </div>
      </Card>
      <Card title="Easier weeks">
        <p className="mb-3 text-sm text-muted">Your coach suggests one when your lifts or recovery call for it. Studies don't show a benefit from taking them by the calendar, but you can.</p>
        <Segmented value={String(s.deloadEvery === 0 ? 0 : s.deloadEvery <= 4 ? 4 : s.deloadEvery <= 6 ? 6 : 8)} onChange={(v) => set({ deloadEvery: Number(v) })} options={[{ value: '0', label: 'When needed' }, { value: '4', label: '4 wk' }, { value: '6', label: '6 wk' }, { value: '8', label: '8 wk' }]} />
      </Card>
      <Card title="Plan">
        <Field label="Started">
          <input type="date" className={inputCls} value={s.programStartDate ?? ''} onChange={(e) => set({ programStartDate: e.target.value || null })} />
        </Field>
        <p className="text-sm text-muted">Workouts, runs and days are changed under Train.</p>
      </Card>
    </>
  );
}

const PROVIDER_OPTIONS: { value: AiProviderId; label: string }[] = [
  { value: 'gemini', label: 'Gemini, free to start' },
  { value: 'groq', label: 'Groq, free and fast' },
  { value: 'openai', label: 'OpenRouter, Mistral or similar' },
  { value: 'anthropic', label: 'Claude' },
  { value: 'ollama', label: 'Ollama on this computer' },
];

/** Model name field with an optional "load list" button for OpenAI-compatible APIs. */
function ModelField({ label, hint, value, onCommit, listFrom }: { label: string; hint?: string; value: string; onCommit: (v: string) => void; listFrom?: { url: string; keyName: string } }) {
  const [models, setModels] = useState<string[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  return (
    <Field label={label} hint={hint}>
      <div className="flex gap-2">
        {models ? (
          <select className={inputCls} value={models.includes(value) ? value : ''} onChange={(e) => onCommit(e.target.value)}>
            <option value="">{value ? `${value} (not in list)` : 'Choose…'}</option>
            {models.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        ) : (
          <LiveText value={value} onCommit={(v) => onCommit(v.trim())} placeholder="model id" />
        )}
        {listFrom && (
          <Button
            size="sm"
            onClick={async () => {
              setErr(null);
              try {
                setModels(await listModels(listFrom.url, await getMeta<string>(listFrom.keyName, '')));
              } catch (e) {
                setErr(e instanceof Error ? e.message : String(e));
              }
            }}
          >
            {models ? 'Reload' : 'List'}
          </Button>
        )}
      </div>
      <ErrorNote error={err} />
    </Field>
  );
}

function KeyField({ name, label, hint }: { name: string; label: string; hint?: string }) {
  // live from the device's meta table, so keys arriving from another device show up right away
  const value = useLiveQuery(() => db.meta.get(`key:${name}`), [name])?.value as string | undefined;
  return (
    <Field label={label} hint={hint}>
      <LiveText
        type="password"
        value={value ?? ''}
        onCommit={async (v) => {
          await setMeta(`key:${name}`, v.trim());
          await keyEdited();
        }}
      />
    </Field>
  );
}

function VaultStatusLine() {
  const sync = useSyncStatus();
  const [status, setStatus] = useState<VaultStatus | null>(null);
  const [pw, setPw] = useState('');
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    reconcileVault().then(setStatus);
  }, [sync.at]);
  if (status === null) return null;
  if (status === 'off') return <p className="mb-3 text-sm text-muted">Keys are stored only on this device. Sign in to an account to sync them (encrypted) to your other devices.</p>;
  if (status === 'ok') return <p className="mb-3 text-sm text-good">Keys sync to your other devices, encrypted with your password. The server can't read them.</p>;
  return (
    <div className="mb-3 rounded-xl bg-surface-2 p-3">
      <p className="mb-2 text-sm">
        {status === 'wrong-password' ? "This device can't open the synced keys (password changed?). Enter your current account password." : 'Enter your account password once to sync API keys between your devices.'}
      </p>
      <div className="flex gap-2">
        <input type="password" autoComplete="current-password" className={inputCls} value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Account password" />
        <Button
          disabled={!pw}
          onClick={async () => {
            setErr(null);
            const r = await unlockVault(pw);
            if (r === 'wrong-password') setErr("That password doesn't open the synced keys.");
            else setPw('');
            setStatus(r);
          }}
        >
          Unlock
        </Button>
      </div>
      <ErrorNote error={err} />
    </div>
  );
}

function ProviderFields({ id, s, set }: { id: AiProviderId; s: Settings; set: (c: Partial<Settings>) => void }) {
  switch (id) {
    case 'gemini':
      return (
        <>
          <KeyField name="gemini" label="Gemini API key" hint="Create one at aistudio.google.com." />
          <ModelField label="Gemini model" hint="If it's often busy, try a lighter model such as gemini-flash-lite-latest." value={s.geminiModel} onCommit={(v) => set({ geminiModel: v })} />
          <p className="mb-3 text-sm text-muted">Gemini's free tier may use what you send (including food photos) to improve Google's models.</p>
        </>
      );
    case 'groq':
      return (
        <>
          <KeyField name="groq" label="Groq API key" hint="Free at console.groq.com, under API Keys." />
          <ModelField label="Text model" value={s.groqModel} onCommit={(v) => set({ groqModel: v })} listFrom={{ url: GROQ_URL, keyName: 'key:groq' }} />
          <ModelField label="Vision model (food photos)" hint="Needs a model that accepts images (see console.groq.com/docs/vision)." value={s.groqVisionModel} onCommit={(v) => set({ groqVisionModel: v })} listFrom={{ url: GROQ_URL, keyName: 'key:groq' }} />
          <p className="mb-3 text-sm text-muted">The free plan has per-minute and daily limits. Check Groq's terms for how they handle your data.</p>
        </>
      );
    case 'openai':
      return (
        <>
          <Field label="API base URL" hint="For example https://openrouter.ai/api/v1 or https://api.mistral.ai/v1">
            <LiveText value={s.openaiBaseUrl} onCommit={(v) => set({ openaiBaseUrl: v.trim() })} />
          </Field>
          <KeyField name="openai" label="API key" />
          <ModelField label="Text model" hint="On OpenRouter, free models end in :free." value={s.openaiModel} onCommit={(v) => set({ openaiModel: v })} listFrom={{ url: s.openaiBaseUrl, keyName: 'key:openai' }} />
          <ModelField label="Vision model (food photos, optional)" hint="Leave empty to use the text model; it must then accept images." value={s.openaiVisionModel} onCommit={(v) => set({ openaiVisionModel: v })} listFrom={{ url: s.openaiBaseUrl, keyName: 'key:openai' }} />
        </>
      );
    case 'anthropic':
      return (
        <>
          <KeyField name="anthropic" label="Claude API key" hint="From console.anthropic.com." />
          <ModelField label="Claude model" value={s.anthropicModel} onCommit={(v) => set({ anthropicModel: v })} />
        </>
      );
    case 'ollama':
      return (
        <>
          <Field label="Ollama URL" hint="Works from the computer running Ollama. Start it with OLLAMA_ORIGINS set to this site's address.">
            <LiveText value={s.ollamaUrl} onCommit={(v) => set({ ollamaUrl: v.trim() })} />
          </Field>
          <ModelField label="Ollama model" hint="Food photo scanning needs a vision model (e.g. llama3.2-vision)." value={s.ollamaModel} onCommit={(v) => set({ ollamaModel: v })} />
        </>
      );
  }
}

function TestButton({ id, s, label }: { id: AiProviderId; s: Settings; label: string }) {
  const [ok, setOk] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="mb-3">
      <Button
        size="sm"
        onClick={async () => {
          setOk(null);
          setErr(null);
          try {
            const ai = await providerById(id, s);
            const r = await ai.generate('Reply with exactly: ok', [{ role: 'user', text: 'ping' }]);
            setOk(`${ai.name}: ${r.trim().slice(0, 40)}`);
          } catch (e) {
            setErr(e instanceof Error ? e.message : String(e));
          }
        }}
      >
        {label}
      </Button>
      {ok && <p className="mt-2 text-sm text-good">{ok}</p>}
      <ErrorNote error={err} />
    </div>
  );
}

function AiSettings({ s, set }: { s: Settings; set: (c: Partial<Settings>) => void }) {
  return (
    <>
    <Card title="Weekly review">
      <label className="flex min-h-11 items-center justify-between gap-3">
        <span className="text-sm">Write it for me every Sunday evening</span>
        <input type="checkbox" checked={s.autoReview} onChange={(e) => set({ autoReview: e.target.checked })} />
      </label>
    </Card>
    <Card title="AI service">
      <p className="mb-3 text-sm text-muted">Runs the conversation, plans, recipes and food photos. Your key talks to the service straight from this device. Only a summary of your training, food and profile is sent.</p>
      <VaultStatusLine />
      <Field label="Service">
        <select className={inputCls} value={s.aiProvider} onChange={(e) => set({ aiProvider: e.target.value as Settings['aiProvider'] })}>
          {PROVIDER_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
          <option value="none">Off</option>
        </select>
      </Field>
      {s.aiProvider !== 'none' && (
        <>
          <ProviderFields id={s.aiProvider} s={s} set={set} />
          <TestButton id={s.aiProvider} s={s} label="Test connection" />
          <div className="mt-2 border-t border-line pt-3">
            <Field label="If it's busy, use" hint="Pick a different service, so one outage doesn't stop the coach.">
              <select className={inputCls} value={s.aiFallback} onChange={(e) => set({ aiFallback: e.target.value as Settings['aiFallback'] })}>
                <option value="none">Nothing</option>
                {PROVIDER_OPTIONS.filter((o) => o.value !== s.aiProvider).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </Field>
            {s.aiFallback !== 'none' && s.aiFallback !== s.aiProvider && (
              <>
                <ProviderFields id={s.aiFallback} s={s} set={set} />
                <TestButton id={s.aiFallback} s={s} label="Test this one" />
              </>
            )}
          </div>
        </>
      )}
    </Card>
    </>
  );
}

function AccountCard() {
  const nav = useNavigate();
  const status = useSyncStatus();
  const [pw, setPw] = useState<'none' | 'change' | 'delete'>('none');
  const [oldPw, setOldPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  if (!account) {
    return (
      <Card title="Account">
        <p className="mb-3 text-sm text-muted">Using this device only. Sign in to sync between your devices and connect Withings or Oura.</p>
        <Button variant="primary" className="w-full" onClick={() => nav('/login')}>
          Sign in or create account
        </Button>
      </Card>
    );
  }

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setErr(null);
    setMsg(null);
    try {
      await fn();
      setMsg(ok);
      setPw('none');
      setOldPw('');
      setNewPw('');
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <Card title="Account">
      <div className="mb-2 flex items-center justify-between">
        <div>
          <div className="font-medium">
            {account.username}{account.isAdmin && <span className="text-sm font-normal text-muted">, admin</span>}
          </div>
          <div className="text-sm text-muted">{account.server.replace(/^https?:\/\//, '')}</div>
        </div>
        <Button size="sm" onClick={() => syncNow()}>
          Sync now
        </Button>
      </div>
      <p className={cx('mb-3 text-sm', status.state === 'error' || status.state === 'signed-out' ? 'text-bad' : 'text-muted')}>
        {status.state === 'syncing' && 'Syncing…'}
        {status.state === 'idle' && (status.message ?? `Synced ${status.at ? new Date(status.at).toLocaleTimeString() : ''}`)}
        {status.state === 'error' && `Sync error: ${status.message}`}
        {status.state === 'signed-out' && status.message}
        {status.state === 'off' && 'Sync off'}
      </p>
      {status.state === 'signed-out' && (
        <Button variant="primary" className="mb-2 w-full" onClick={() => nav('/login')}>
          Sign in again
        </Button>
      )}
      <div className="grid grid-cols-2 gap-2">
        <Button size="sm" onClick={() => signOut(false)}>
          Sign out
        </Button>
        <Button size="sm" onClick={() => setPw(pw === 'change' ? 'none' : 'change')}>
          Change password
        </Button>
      </div>
      <Button size="sm" variant="ghost" className="mt-1 w-full" onClick={() => confirm("Sign out and delete this account's data from this device? It stays on the server.") && signOut(true)}>
        Sign out and remove data from this device
      </Button>
      {pw === 'change' && (
        <div className="mt-3 rounded-xl bg-surface-2 p-3">
          <Field label="Current password">
            <input type="password" autoComplete="current-password" className={inputCls} value={oldPw} onChange={(e) => setOldPw(e.target.value)} />
          </Field>
          <Field label="New password (8+ characters)">
            <input type="password" autoComplete="new-password" className={inputCls} value={newPw} onChange={(e) => setNewPw(e.target.value)} />
          </Field>
          <Button variant="primary" className="w-full" disabled={!oldPw || newPw.length < 8} onClick={() => run(() => changePassword(oldPw, newPw), 'Password changed. Other devices were signed out.')}>
            Change password
          </Button>
        </div>
      )}
      <button className="mt-3 min-h-11 text-sm text-muted" onClick={() => setPw(pw === 'delete' ? 'none' : 'delete')}>
        Delete account
      </button>
      {pw === 'delete' && (
        <div className="mt-2 rounded-xl bg-surface-2 p-3">
          <p className="mb-2 text-sm text-bad">Deletes the account and all its data from the server and this device. Export a backup first if you want to keep anything.</p>
          <Field label="Password">
            <input type="password" autoComplete="current-password" className={inputCls} value={oldPw} onChange={(e) => setOldPw(e.target.value)} />
          </Field>
          <Button variant="danger" className="w-full" disabled={!oldPw} onClick={() => run(() => deleteAccount(oldPw), '')}>
            Delete my account
          </Button>
        </div>
      )}
      {msg && <p className="mt-2 text-sm text-good">{msg}</p>}
      <ErrorNote error={err} />
    </Card>
  );
}

function AdminCard() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [fresh, setFresh] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = () => adminOverview().then(setData).catch((e) => setErr(e instanceof Error ? e.message : String(e)));
  useEffect(() => {
    load();
  }, []);
  const day = (ms: number | null) => (ms ? new Date(ms).toLocaleDateString() : '–');
  return (
    <Card title="Accounts">
      {data && (
        <ul className="mb-3 divide-y divide-line text-sm">
          {data.users.map((u) => (
            <li key={u.username} className="flex justify-between py-1.5">
              <span>
                {u.username}
                {u.isAdmin && <span className="text-muted">, admin</span>}
              </span>
              <span className="text-sm text-muted tnum">
                last here {day(u.lastSeen)}
              </span>
            </li>
          ))}
        </ul>
      )}
      <Button
        className="w-full"
        onClick={async () => {
          setErr(null);
          try {
            const r = await createInvite();
            setFresh(r.code);
            load();
          } catch (e) {
            setErr(e instanceof Error ? e.message : String(e));
          }
        }}
      >
        Create invite code
      </Button>
      {fresh && (
        <div className="mt-3 rounded-xl bg-surface-2 p-3 text-center">
          <div className="text-2xl font-semibold tracking-widest tnum">{fresh}</div>
          <p className="mt-1 text-sm text-muted">Single use, valid 14 days. Send it with the server address: {account?.server}</p>
          <Button size="sm" className="mt-2" onClick={() => navigator.clipboard?.writeText(`Lock-In invite\nApp: ${location.origin}${location.pathname}\nServer: ${account?.server}\nInvite code: ${fresh}`).then(() => toast('Copied'))}>
            Copy invite message
          </Button>
        </div>
      )}
      {data && data.invites.length > 0 && (
        <details className="mt-3">
          <summary className="cursor-pointer text-sm text-muted">Recent invites</summary>
          <ul className="mt-1 text-sm text-muted tnum">
            {data.invites.map((i) => (
              <li key={i.code} className="flex justify-between py-0.5">
                <span>{i.code}</span>
                <span>{i.usedBy ? `used by ${i.usedBy}` : i.expiresAt < Date.now() ? 'expired' : `open until ${day(i.expiresAt)}`}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      <ErrorNote error={err} />
    </Card>
  );
}

function IntegrationsCard() {
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function connect(provider: 'withings' | 'oura') {
    setErr(null);
    try {
      const r = (await workerFetch(`/oauth/${provider}/start`, { method: 'POST', body: JSON.stringify({ returnTo: location.href.split('#')[0] + '#/settings' }) })) as { url: string };
      location.href = r.url;
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  async function pullNow() {
    setErr(null);
    setMsg('Fetching…');
    try {
      const r = (await workerFetch('/integrations/run', { method: 'POST' })) as { withings?: string; oura?: string };
      await syncNow();
      setMsg(`Withings: ${r.withings ?? 'not connected'}. Oura: ${r.oura ?? 'not connected'}`);
    } catch (e) {
      setMsg(null);
      setErr(e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <Card>
      <Link to="/health-setup" className="mb-3 flex items-center justify-between rounded-xl bg-surface-2 px-3 py-2.5">
        <span>
          <span className="block font-medium">Apple Health</span>
          <span className="block text-sm text-muted">Steps, activity and Cronometer, through a Shortcut</span>
        </span>
        <Icon name="next" className="h-4 w-4 shrink-0 text-faint" />
      </Link>
      {!account && <p className="mb-3 text-sm text-muted">These need an account, under Account and sync.</p>}
      <div className="grid grid-cols-2 gap-2">
        <Button onClick={() => connect('withings')} disabled={!account}>
          Connect Withings
        </Button>
        <Button onClick={() => connect('oura')} disabled={!account}>
          Connect Oura
        </Button>
      </div>
      <Button className="mt-2 w-full" variant="ghost" onClick={pullNow} disabled={!account}>
        Fetch now
      </Button>
      {msg && <p className="mt-2 text-sm text-muted">{msg}</p>}
      <ErrorNote error={err} />
    </Card>
  );
}

function DataSettings({ lastExportAt }: { lastExportAt?: number }) {
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null));
  }, []);
  return (
    <Card title="Backup">
      <p className="mb-3 text-sm text-muted">
        Last backup: {lastExportAt ? new Date(lastExportAt).toLocaleDateString('en-GB') : 'never'}.{persisted === false && ' Your browser may clear this data if space runs out, so back up or sign in.'}
      </p>
      <Button variant="primary" className="mb-2 w-full" onClick={() => exportJson()}>
        Back up everything
      </Button>
      <h3 className="mb-2 mt-5 font-semibold">Spreadsheets</h3>
      <div className="mb-5 grid grid-cols-2 gap-2">
        {(Object.keys(CSV_EXPORTS) as (keyof typeof CSV_EXPORTS)[]).map((k) => (
          <Button key={k} size="sm" onClick={() => exportCsv(k)}>
            {CSV_EXPORTS[k]}
          </Button>
        ))}
      </div>
      <label className="mb-2 block">
        <span className="inline-flex w-full cursor-pointer justify-center rounded-xl bg-surface-2 px-4 py-2.5 font-medium">Restore a backup</span>
        <input
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            setErr(null);
            try {
              setMsg(`Merged ${await importJson(f)} records.`);
            } catch (x) {
              setErr(x instanceof Error ? x.message : String(x));
            }
          }}
        />
      </label>
      <Link to="/import" className="block rounded-xl bg-surface-2 px-4 py-2.5 text-center font-medium">
        Import from Strong, Hevy or a spreadsheet
      </Link>
      {msg && <p className="mt-2 text-sm text-good">{msg}</p>}
      <ErrorNote error={err} />
    </Card>
  );
}
