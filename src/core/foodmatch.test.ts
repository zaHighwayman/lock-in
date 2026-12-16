import { describe, expect, it } from 'vitest';
import { SEED_FOODS } from '../db/seed';
import { matchFood } from './foodmatch';

describe('matchFood', () => {
  it('matches exact names regardless of case', () => {
    expect(matchFood('onion', SEED_FOODS)?.id).toBe('f-onion');
  });
  it('matches on the part before the comma', () => {
    expect(matchFood('Red lentils', SEED_FOODS)?.id).toBe('f-red-lentils');
  });
  it('matches when every typed word is in the library name', () => {
    expect(matchFood('chicken breast', SEED_FOODS)?.id).toBe('f-chicken-breast');
    expect(matchFood('crushed tomatoes', SEED_FOODS)?.id).toBe('f-crushed-tomatoes');
  });
  it('returns nothing for unknown foods', () => {
    expect(matchFood('tofu', SEED_FOODS)).toBeUndefined();
    expect(matchFood('', SEED_FOODS)).toBeUndefined();
  });
});
