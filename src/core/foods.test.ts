import { describe, expect, it } from 'vitest';
import { SEED_FOODS } from '../db/seed';
import { matchFood, searchFoods } from './foodmatch';
import { FOOD_CATALOG, mergeFoods } from './foods';

const all = mergeFoods(SEED_FOODS);
describe('the built-in foods', () => {
  it('have unique names and plausible numbers', () => {
    expect(new Set(FOOD_CATALOG.map((f) => f.id)).size).toBe(FOOD_CATALOG.length);
    for (const f of FOOD_CATALOG) {
      const { kcal, protein, carbs, fat, sodiumMg } = f.per100;
      for (const v of [kcal, protein, carbs, fat, sodiumMg]) expect(Number.isFinite(v), f.name).toBe(true);
      expect(protein + carbs + fat, f.name).toBeLessThanOrEqual(101);
      // energy must fit the macros (fibre, acids and alcohol explain small gaps)
      const sum = protein * 4 + carbs * 4 + fat * 9;
      expect(Math.abs(sum - kcal), `${f.name}: ${kcal} against ${sum}`).toBeLessThanOrEqual(Math.max(14, kcal * (/cinnamon|turmeric|chili|cumin|curry|paprika|pepper|oregano/i.test(f.name) ? 0.5 : 0.2)));
    }
  });
  it.each([
    ['pasta', /^Pasta, dry/], ['tuna', /^Tuna in water/], ['milk', /^Milk 1.5/], ['oliiviöljyä', /^Olive oil/], ['riisi', /rice, dry/i], ['eggs', /^Egg$/], ['chicken', /^Chicken breast/],
    ['Cottage cheese', /^Cottage cheese/], ['raejuusto', /^Cottage cheese/], ['onion, chopped', /^Onion/], ['chopped tomatoes', /^Crushed tomatoes/], ['kananmunaa', /^Egg$/], ['minced turkey', /^Turkey mince/], ['sweet potatoes', /^Sweet potato/],
    ['butter', /^Butter$/], ['peanut butter', /^Peanut butter/], ['coconut milk', /^Coconut milk/], ['black pepper', /^Black pepper/], ['red pepper', /^Bell pepper/], ['oat milk', /^Oat drink/],
  ])('finds %s', (typed, want) => expect(matchFood(typed, all)?.name).toMatch(want));
  it('does not guess wildly', () => {
    expect(matchFood('dragon fruit', all)).toBeUndefined();
    expect(matchFood('xyz', all)).toBeUndefined();
  });
  it('puts the obvious hit first when searching', () => {
    expect(searchFoods('pasta', all)[0].name).toMatch(/pasta/i);
    expect(searchFoods('banaani', all)[0].name).toBe('Banana');
  });
});
