// Outside-budget expenses taken from a goal, in the reducers: the same rules the server enforces.

import { describe, expect, it } from 'vitest';
import { goalProgress } from '../../shared/calc';
import { seedState } from '../../shared/seed';
import { canRemoveGoal, newOutside, outsideChange, reduce } from './reducers';

const OCT = '2026-10';
const input = { date: '2026-10-07', name: 'Car repair', amount: 100, accountId: 'dr', cur: 'DOP' as const };

describe('outside expense from a goal', () => {
  it('keeps the goal, refuses one that does not exist, and ignores no goal', () => {
    const s = seedState();
    const goal = s.goals[0]!;
    expect(newOutside(s, OCT, { ...input, goalId: goal.id }, 'o1')).toMatchObject({ goalId: goal.id });
    expect(newOutside(s, OCT, { ...input, goalId: 'nope' }, 'o1')).toBeNull();
    expect(newOutside(s, OCT, input, 'o1')).not.toHaveProperty('goalId');
  });

  it('lowers the goal while it exists, blocks deleting the goal, and editing can unlink it', () => {
    const s = seedState();
    const goal = s.goals.find((g) => !s.contribs.some((c) => c.goalId === g.id)) ?? s.goals[0]!;
    const before = goalProgress(s, goal).saved;
    const row = newOutside(s, OCT, { ...input, cur: goal.cur, goalId: goal.id }, 'o1')!;
    const added = reduce(s, { type: 'outside/add', row });
    expect(goalProgress(added, goal).saved).toBeLessThan(before);
    expect(canRemoveGoal(added, goal.id)).toBe(false);
    const unlinked = reduce(added, { type: 'outside/patch', id: 'o1', patch: outsideChange(added, { goalId: null }) });
    expect(goalProgress(unlinked, goal).saved).toBeCloseTo(before, 8);
    expect(outsideChange(added, { goalId: 'nope' })).toEqual({});
  });
});
