import { describe, expect, it } from 'vitest';
import { parseIngredient, parseIngredientList } from './ingredients';

const p = (s: string) => parseIngredient(s)!;
describe('reading typed ingredients', () => {
  it('understands weights', () => {
    expect(p('400 g chicken breast')).toEqual({ name: 'Chicken breast', grams: 400 });
    expect(p('400g chicken breast').grams).toBe(400);
    expect(p('1,5 kg potatoes').grams).toBe(1500);
    expect(p('chicken breast 400 g')).toEqual({ name: 'Chicken breast', grams: 400 });
    expect(p('200 chicken')).toEqual({ name: 'Chicken', grams: 200 });
  });
  it('converts volumes by what the food is', () => {
    expect(p('2 dl rice')).toEqual({ name: 'Rice', grams: 166, from: '2 dl' });
    expect(p('2 dl milk').grams).toBe(200);
    expect(p('1 rkl öljyä').grams).toBeCloseTo(14, 0);
    expect(p('rice 2 dl').grams).toBe(166);
  });
  it('converts counts', () => {
    expect(p('3 eggs')).toEqual({ name: 'Eggs', grams: 165, from: '3' });
    expect(p('½ onion').grams).toBe(50);
    expect(p('1 1/2 onions').grams).toBe(150);
    expect(p('2 cloves garlic').grams).toBe(8);
    expect(p('1 can of crushed tomatoes')).toMatchObject({ name: 'Crushed tomatoes', grams: 400 });
  });
  it('does not mistake a letter of the name for a unit', () => {
    expect(p('2 lemons')).toMatchObject({ name: 'Lemons', grams: 140 });
    expect(p('1 green pepper')).toMatchObject({ name: 'Green pepper', grams: 150 });
  });
  it('keeps names without amounts', () => {
    expect(p('Black pepper')).toEqual({ name: 'Black pepper', grams: null });
    expect(parseIngredient('  ')).toBeNull();
  });
  it('reads a pasted list with bullets and headings', () => {
    const l = parseIngredientList('Ingredients\n- 500 g minced turkey\n• 2 dl rice\n\nFor the sauce:\n1 onion, chopped');
    expect(l.map((x) => x.name)).toEqual(['Minced turkey', 'Rice', 'Onion, chopped']);
  });
});
