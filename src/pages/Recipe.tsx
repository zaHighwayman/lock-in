import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { logRecipePortion } from '../app/actions';
import { nextCookDays } from '../app/cooking';
import { useAi, useSettings } from '../app/hooks';
import { shortDate, today, weekday } from '../core/dates';
import { fmtSalt, perPortion } from '../core/rules/nutrition';
import { patch, save, uid } from '../db/repo';
import { db } from '../db/schema';
import { Icon } from '../ui/icons';
import { Button, Card, cx, inputCls, Page, Stat } from '../ui/kit';
import { toast } from '../ui/toast';
import { CookedSheet, GenerateSheet, RecipeBody } from './Food';
import { DAY_NAMES } from './Train';

export default function RecipePage() {
  const { id = '' } = useParams();
  const nav = useNavigate();
  const settings = useSettings();
  const ai = useAi();
  const recipe = useLiveQuery(async () => (await db.recipes.get(id)) ?? null, [id]);
  const notes = useLiveQuery(() => db.recipeFeedback.where('recipeId').equals(id).toArray(), [id]) ?? [];
  const plans = useLiveQuery(() => db.mealPlans.toArray(), []) ?? [];
  const [adapting, setAdapting] = useState(false);
  const [cooking, setCooking] = useState(false);
  const [note, setNote] = useState('');

  if (recipe === undefined) return <Page title=" ">{null}</Page>;
  if (recipe === null) return <Page title="Recipe not found" back={() => nav('/food?tab=recipes')}>{null}</Page>;

  const p = perPortion(recipe);
  const saltShare = settings.sodiumCeilingMg ? p.sodiumMg / settings.sodiumCeilingMg : null;
  const written = notes.filter((n) => n.comment && n.kind !== 'edit').sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 5);
  const cookDay = nextCookDays(settings.cookDays, plans, 1)[0];
  const planned = plans.some((x) => x.date >= today() && x.items.some((i) => i.recipeId === recipe.id));

  async function rate(r: 1 | -1) {
    const next = recipe!.rating === r ? 0 : r;
    await patch('recipes', recipe!.id, { rating: next });
    if (next) await save('recipeFeedback', { id: uid(), recipeId: recipe!.id, recipeName: recipe!.name, date: today(), kind: next === 1 ? 'like' : 'dislike' });
  }

  return (
    <Page
      title={recipe.name}
      back={() => nav(-1)}
      sub={`${recipe.servings} portions, ${recipe.freezerFriendly ? 'freezes well' : `${recipe.fridgeDays ?? 3} days in the fridge`}`}
      right={
        <Button size="sm" onClick={() => nav(`/food/recipe/${recipe.id}/edit`)}>
          Edit
        </Button>
      }
    >
      <Card title="One portion">
        <div className="grid grid-cols-4 gap-2">
          <Stat label="kcal" value={p.kcal} />
          <Stat label="Protein" value={`${Math.round(p.protein)} g`} />
          <Stat label="Carbs" value={`${Math.round(p.carbs)} g`} />
          <Stat label="Fat" value={`${Math.round(p.fat)} g`} />
        </div>
        <p className={cx('mt-2 text-sm', saltShare !== null && saltShare > 0.35 ? 'text-warn' : 'text-muted')}>
          {fmtSalt(p.sodiumMg)} g salt{saltShare !== null && `, ${Math.round(saltShare * 100)} % of your daily limit`}
        </p>
      </Card>

      <div className="mb-3 grid grid-cols-2 gap-2">
        <Button variant="primary" onClick={() => setCooking(true)}>
          I cooked this
        </Button>
        <Button className="bg-surface" onClick={async () => { await logRecipePortion(recipe); toast(`Logged ${recipe.name}`); }}>
          Log a portion
        </Button>
        <Button
          className="col-span-2 bg-surface"
          disabled={planned || !cookDay}
          onClick={async () => {
            const now = await db.mealPlans.get(cookDay);
            await save('mealPlans', { ...(now ?? { id: cookDay, date: cookDay, checked: [], items: [] }), items: [...(now?.items ?? []), { recipeId: recipe.id, portions: recipe.servings }] });
            toast('Added to your cooking day and shopping list');
          }}
        >
          {planned ? 'Planned to cook' : cookDay === today() ? 'Cook it today' : `Cook it ${DAY_NAMES[weekday(cookDay) - 1]} ${shortDate(cookDay)}`}
        </Button>
      </div>

      <Card title="Ingredients">
        <RecipeBody r={{ ingredients: recipe.ingredients, steps: [] }} />
      </Card>
      {recipe.steps.length > 0 && (
        <Card title="Method">
          <ol className="list-decimal space-y-3 pl-5">{recipe.steps.map((s, k) => <li key={k}>{s}</li>)}</ol>
        </Card>
      )}

      <Card title="How was it?">
        <div className="mb-2 grid grid-cols-2 gap-2">
          <Button aria-pressed={recipe.rating === 1} className={cx(recipe.rating === 1 && 'bg-good! text-surface')} onClick={() => rate(1)}>
            <Icon name="thumbUp" /> Good
          </Button>
          <Button aria-pressed={recipe.rating === -1} className={cx(recipe.rating === -1 && 'bg-bad! text-surface')} onClick={() => rate(-1)}>
            <Icon name="thumbDown" /> Not for me
          </Button>
        </div>
        <form
          className="flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!note.trim()) return;
            await save('recipeFeedback', { id: uid(), recipeId: recipe.id, recipeName: recipe.name, date: today(), kind: 'comment', comment: note.trim() });
            setNote('');
          }}
        >
          <input className={cx(inputCls, 'min-w-0 flex-1')} placeholder="More chili next time" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Note" />
          <Button type="submit" disabled={!note.trim()}>
            Save
          </Button>
        </form>
        {written.length > 0 && <ul className="mt-3 space-y-1 text-sm text-muted">{written.map((n) => <li key={n.id}>{shortDate(n.date)}: {n.comment}</li>)}</ul>}
      </Card>

      <div className="grid grid-cols-2 gap-2">
        {ai && (
          <Button className="bg-surface" onClick={() => setAdapting(true)}>
            Suggest a version
          </Button>
        )}
        <Button className="bg-surface" onClick={() => nav(`/food/recipe/new?from=${recipe.id}`)}>
          Duplicate
        </Button>
        <Button
          className="col-span-2"
          variant="ghost"
          onClick={async () => {
            await patch('recipes', recipe.id, { archived: !recipe.archived });
            if (!recipe.archived) nav('/food?tab=recipes');
            toast(recipe.archived ? 'Back in your recipes' : 'Put away', () => patch('recipes', recipe.id, { archived: recipe.archived }));
          }}
        >
          {recipe.archived ? 'Bring back' : 'Put away'}
        </Button>
      </div>

      {adapting && <GenerateSheet base={recipe} onClose={() => setAdapting(false)} />}
      {cooking && <CookedSheet recipe={recipe} portions={recipe.servings} onClose={() => setCooking(false)} />}
    </Page>
  );
}
