// An outside-budget expense taken from a savings goal: migration 0017, the API, the goal's saved amount and deleting.

import { describe, expect, it } from 'vitest';
import type { StateResponse } from '../shared/api';
import { balances, goalProgress, goalWithdrawals } from '../shared/calc';
import { seedState } from '../shared/seed';
import type { OutsideExpense } from '../shared/types';
import { applyMigrations, createTestDb, migrationFiles } from './d1-node';
import { loadState, replaceAll } from './db';
import { client, FRANK, makeEnv } from './test-util';

const F = FRANK.id;
const OCT = '2026-10';
const body = { monthKey: OCT, date: '2026-10-07', name: 'Car repair', amount: 1000, accountId: 'dr', cur: 'DOP' as const };

async function seeded() {
  const t = makeEnv();
  await replaceAll(t.db, F, seedState());
  return { ...t, api: client(t.env) };
}

const savedOf = async (db: Parameters<typeof loadState>[0], goalId: string) => {
  const state = await loadState(db, F);
  return goalProgress(state, state.goals.find((g) => g.id === goalId)!).saved;
};

describe('migration 0017', () => {
  it('only adds the optional column and changes no existing row', () => {
    const files = migrationFiles();
    const at = files.indexOf('0017_outside_goal_link.sql');
    expect(at).toBeGreaterThan(-1);
    const db = createTestDb(files.slice(0, at));
    db.sqlite.exec(`
      INSERT INTO months (user_id, key, closed, closed_at) VALUES ('frank', '2026-10', 0, NULL);
      INSERT INTO accounts (user_id, id, name, currency, opening, hidden, sort) VALUES ('frank', 'dr', 'DR', 'DOP', 100, 0, 0);
      INSERT INTO outside_expenses (user_id, id, month_key, date, name, account_id, amount, currency) VALUES ('frank', 'o1', '2026-10', '2026-10-01', 'n', 'dr', 5, 'DOP');
    `);
    const before = db.sqlite.prepare('SELECT * FROM outside_expenses').all().map((r) => ({ ...r }));
    applyMigrations(db, ['0017_outside_goal_link.sql']);
    expect(db.sqlite.prepare('SELECT * FROM outside_expenses').all().map((r) => ({ ...r }))).toEqual(before.map((r) => ({ ...r, goal_id: null })));
  });
});

describe('outside expense taken from a goal', () => {
  it('lowers what the goal saved while it exists, and deleting it gives it back', async () => {
    const { api, db } = await seeded();
    const goalId = (await loadState(db, F)).goals[0]!.id;
    const before = await savedOf(db, goalId);
    const created = await api.post<OutsideExpense>('/api/outside-expenses', { ...body, goalId });
    expect(created.status).toBe(201);
    expect(created.body.goalId).toBe(goalId);
    const state = (await api.get<StateResponse>('/api/state')).body.state;
    expect(goalWithdrawals(state, goalId).map((o) => o.id)).toEqual([created.body.id]);
    const cur = state.goals.find((g) => g.id === goalId)!.cur;
    const taken = before - (await savedOf(db, goalId));
    expect(taken).toBeGreaterThan(0);
    if (cur === 'DOP') expect(taken).toBeCloseTo(1000, 6);

    expect((await api.del(`/api/outside-expenses/${created.body.id}`)).status).toBe(200);
    expect(await savedOf(db, goalId)).toBeCloseTo(before, 6);
  });

  it('does not move any account balance while it is linked to a goal', async () => {
    const { api, db } = await seeded();
    const goalId = (await loadState(db, F)).goals[0]!.id;
    const balance = async () => balances(await loadState(db, F), OCT).accounts.find((a) => a.account.id === 'dr')!.balance;
    const start = await balance();
    const o = await api.post<OutsideExpense>('/api/outside-expenses', { ...body, goalId });
    expect(await balance()).toBeCloseTo(start, 8);
    await api.patch(`/api/outside-expenses/${o.body.id}`, { goalId: null });
    expect(await balance()).toBeCloseTo(start - 1000, 8);
  });

  it('can be linked, changed or unlinked by editing, and an expense without goal changes nothing', async () => {
    const { api, db } = await seeded();
    const goalId = (await loadState(db, F)).goals[0]!.id;
    const before = await savedOf(db, goalId);
    const plain = await api.post<OutsideExpense>('/api/outside-expenses', body);
    expect('goalId' in plain.body).toBe(false);
    expect(await savedOf(db, goalId)).toBeCloseTo(before, 6);
    const linked = await api.patch<OutsideExpense>(`/api/outside-expenses/${plain.body.id}`, { goalId });
    expect(linked.body.goalId).toBe(goalId);
    expect(await savedOf(db, goalId)).toBeLessThan(before);
    const unlinked = await api.patch<OutsideExpense>(`/api/outside-expenses/${plain.body.id}`, { goalId: null });
    expect('goalId' in unlinked.body).toBe(false);
    expect(await savedOf(db, goalId)).toBeCloseTo(before, 6);
  });

  it('refuses a goal that does not exist, and blocks deleting the goal while an expense uses it', async () => {
    const { api, db } = await seeded();
    expect((await api.post('/api/outside-expenses', { ...body, goalId: 'nope' })).status).toBe(400);
    const plain = await api.post<OutsideExpense>('/api/outside-expenses', body);
    expect((await api.patch(`/api/outside-expenses/${plain.body.id}`, { goalId: 'nope' })).status).toBe(400);

    const state = await loadState(db, F);
    const goal = state.goals.find((g) => !state.contribs.some((c) => c.goalId === g.id))!;
    const g = goal ?? (await api.post<{ id: string }>('/api/goals', { name: 'Empty', cur: 'DOP' })).body;
    await api.post('/api/outside-expenses', { ...body, goalId: g.id });
    const r = await api.del(`/api/goals/${g.id}`);
    expect(r.status).toBe(409);
  });
});
