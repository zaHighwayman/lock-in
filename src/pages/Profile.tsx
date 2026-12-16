// Who you are and what your body needs. Plans, the coach and recipes all start from this.
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBodyweight, useSettings } from '../app/hooks';
import type { Goal, Settings } from '../core/model';
import { proteinTarget, saltG, sodiumMgFromSalt } from '../core/rules/nutrition';
import { save } from '../db/repo';
import { Button, Card, Field, NumInput, Page, Segmented, cx, inputCls } from '../ui/kit';

const GOALS: { value: Goal; label: string; hint: string }[] = [
  { value: 'lean-bulk', label: 'Build muscle', hint: 'A small calorie surplus, so you gain slowly and mostly muscle.' },
  { value: 'recomp', label: 'Both', hint: 'Calories around maintenance: build muscle and lose fat slowly at the same time.' },
  { value: 'cut', label: 'Lose fat', hint: 'A small deficit that protects your muscle.' },
];

export default function ProfilePage() {
  const nav = useNavigate();
  const settings = useSettings();
  const bw = useBodyweight();
  const [p, setP] = useState<Settings | null>(null);
  const s = p ?? settings;
  // functional update: several quick changes must not overwrite each other
  const set = (c: Partial<Settings>) => setP((prev) => ({ ...(prev ?? settings), ...c }));
  const first = !settings.profileDone;
  const ready = first ? !!p?.birthYear && !!p?.heightCm : !!s.birthYear && !!s.heightCm;
  const submit = async (to: string) => {
    await save('settings', { ...settings, ...p, profileDone: true });
    if (first) nav(to, { replace: true });
    else nav(-1);
  };

  return (
    <Page title={first ? 'Welcome' : 'You'} back={first ? undefined : () => nav(-1)} sub={first ? 'A few basics, so your targets fit you. Everything can be changed later.' : undefined}>
      <Card title="Basics">
        <Field label="Name (optional)">
          <input className={inputCls} value={s.displayName ?? ''} onChange={(e) => set({ displayName: e.target.value })} autoComplete="given-name" />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Birth year">
            <NumInput value={first && !p?.birthYear ? null : s.birthYear} placeholder="Year" onChange={(v) => set({ birthYear: v && v > 1900 && v < new Date().getFullYear() - 9 ? Math.round(v) : 0 })} />
          </Field>
          <Field label="Height, cm">
            <NumInput value={first && !p?.heightCm ? null : s.heightCm} placeholder="cm" onChange={(v) => set({ heightCm: v && v >= 100 && v <= 250 ? v : 0 })} />
          </Field>
        </div>
        <div className="mb-1.5 text-sm text-muted">Sex, used to estimate calories</div>
        <Segmented value={s.sex} onChange={(v) => set({ sex: v })} options={[{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }, { value: 'other', label: 'Not saying' }]} />
      </Card>

      <Card title="Goal">
        <Segmented className="mb-2" value={s.goal} onChange={(v) => set({ goal: v })} options={GOALS.map((g) => ({ value: g.value, label: g.label }))} />
        <p className="mb-4 text-sm text-muted">{GOALS.find((g) => g.value === s.goal)?.hint}</p>
        <Field label="In your own words (optional)">
          <textarea className={cx(inputCls, 'h-20')} value={s.goalText ?? ''} onChange={(e) => set({ goalText: e.target.value })} placeholder="Stronger legs, first pull-up, a faster 10 km" />
        </Field>
      </Card>

      <Card title="Food">
        <Field label="Allergies and foods you don't eat">
          <textarea className={cx(inputCls, 'h-20')} value={s.dietNotes ?? ''} onChange={(e) => set({ dietNotes: e.target.value })} placeholder="Vegetarian, lactose-free, no nuts" />
        </Field>
        <Field label="Likes and dislikes (optional)">
          <textarea className={cx(inputCls, 'h-20')} value={s.foodPreferences ?? ''} onChange={(e) => set({ foodPreferences: e.target.value })} placeholder="Spicy food, cheap ingredients, one pot" />
        </Field>
      </Card>

      <Card title="Set by a doctor or dietitian">
        <p className="mb-2 text-sm text-muted">Leave these off if nobody has told you otherwise. When on, the coach never works around them.</p>
        <Toggle label="Low-salt diet" on={s.lowSodium} onChange={(lowSodium) => set({ lowSodium })} />
        {s.lowSodium && (
          <Field label="Salt limit, g a day" hint="If you were given sodium in mg, divide it by 400.">
            <NumInput value={s.sodiumCeilingMg === null ? null : Math.round(saltG(s.sodiumCeilingMg) * 10) / 10} onChange={(v) => set({ sodiumCeilingMg: v === null ? null : sodiumMgFromSalt(v) })} placeholder="5" />
          </Field>
        )}
        <Toggle label="Fixed protein amount" on={s.proteinLocked} onChange={(proteinLocked) => set({ proteinLocked })} />
        {(s.proteinLocked || !first) && (
          <Field label="Protein, g per kg" hint={`${proteinTarget(bw, s.proteinGPerKg)} g a day at ${bw} kg.${s.proteinLocked ? '' : ' Around 1.6 to 2 is enough for building muscle.'}`}>
            <NumInput value={s.proteinGPerKg} onChange={(v) => v && v >= 0.5 && v <= 3 && set({ proteinGPerKg: v })} />
          </Field>
        )}
      </Card>

      <Button variant="primary" size="lg" className="w-full" disabled={!ready} onClick={() => submit('/plan')}>
        {first ? 'Next: your plan' : 'Save'}
      </Button>
      {!ready && <p className="mt-2 text-center text-sm text-muted">Add your birth year and height first.</p>}
      {first && (
        <div className="mt-1 grid">
          <Button variant="ghost" disabled={!ready} onClick={() => submit('/')}>
            Look around first
          </Button>
          <Button variant="ghost" onClick={() => nav('/login')}>
            I already have an account
          </Button>
        </div>
      )}
    </Page>
  );
}

function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="mb-2 flex min-h-11 items-center justify-between gap-3">
      {label}
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}
