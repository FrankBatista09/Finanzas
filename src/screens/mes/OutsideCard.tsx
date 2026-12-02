import { memo, useMemo, useState } from 'react';
import { outsideOf, outsideSummary } from '../../../shared/calc';
import { CURRENCIES } from '../../../shared/constants';
import { f2 } from '../../../shared/format';
import type { Goal, OutsideExpense } from '../../../shared/types';
import { useI18n, useStrings } from '../../i18n';
import { useFinanzas } from '../../store';
import type { AccountOption, Actions } from '../../store';
import { AddButton, AddRow, AddRowButton, ExpandableCard, CardHeader, CellDate, CellNumber, CellSelect, CellText, DeleteButton, Num, SheetTable, Td, Th, useAddRow } from '../../ui';
import type { AddRowControl } from '../../ui';
import { goalOptions } from '../ahorros/model';
import { afterOutsideAdded, canAddOutside, draftAccount, draftCurrency, newOutsideDraft, outsideInput } from './drafts';
import type { OutsideDraft } from './drafts';
import { NotesCell } from './NotesCell';
import { MAX_LEN, rowAccountOptions } from './rows';
import { MES } from './strings';
import styles from './TransactionsCard.module.css';

/** What MesScreen holds so the link in "Transaction history" can open this card even when it is not visible. */
export interface OutsideAdding {
  control: AddRowControl;
  draft: OutsideDraft;
  setDraft: (update: (draft: OutsideDraft) => OutsideDraft) => void;
}

export function useOutsideAdding(): OutsideAdding {
  const [draft, setDraft] = useState(newOutsideDraft);
  const control = useAddRow(() => setDraft(newOutsideDraft()));
  return { control, draft, setDraft };
}

/** The card shows when the month has any or when its add row is open; otherwise it does not exist (no empty table). */
export function outsideCardVisible(count: number, adding: OutsideAdding): boolean {
  return count > 0 || adding.control.open;
}

/**
 * "Outside budget": expenses that come out of an account (they reduce its balance like a transaction) but are not part
 * of the budget: they do not count toward used, available or the categories. The header gives their count and total.
 */
export function OutsideCard({ adding: { control, draft, setDraft } }: { adding: OutsideAdding }) {
  const { state, monthKey, month, main, second, inBoth, accounts, defaultAccount, accountOptions, readOnly, draftDate, actions } = useFinanzas();
  const { t } = useI18n();
  const s = useStrings(MES);
  const visible = useMemo(() => accountOptions(), [state.accounts]);
  const ctx = { accounts, defaultAccount, main };
  const draftAccountId = draftAccount(draft, ctx)?.id ?? '';
  const summary = outsideSummary(state, monthKey);

  const add = () => {
    if (!canAddOutside(draft) || !actions.addOutside(outsideInput(draft, draftDate, ctx))) return false;
    setDraft(afterOutsideAdded);
    return true;
  };

  return (
    <ExpandableCard title={s('outsideTitle')}>
      <CardHeader
        wrap
        title={s('outsideTitle')}
        meta={
          <>
            {s('outsideMeta', { count: summary.count })} <Num tone="ink">{f2(summary.total)} {main}</Num>
          </>
        }
        action={!readOnly && <AddRowButton control={control}>{s('addOutside')}</AddRowButton>}
      />
      <SheetTable minWidth={1020} label={s('outsideTitle')}>
        <thead>
          <tr>
            <Th width={128}>{t('date')}</Th>
            <Th>{s('description')}</Th>
            <Th>{t('account')}</Th>
            <Th>{s('outsideGoal')}</Th>
            <Th align="right" width={100}>
              {t('amount')}
            </Th>
            <Th width={60}>{t('currencyShort')}</Th>
            <Th align="right">{main}</Th>
            {second && <Th align="right">{second}</Th>}
            <Th>{s('notes')}</Th>
            <Th blank width={56} />
          </tr>
        </thead>
        <tbody>
          {!readOnly && (
            <AddRow control={control} onAdd={add}>
              <Td kind="edit">
                <CellDate value={draft.date ?? draftDate} onCommit={(date) => setDraft((d) => ({ ...d, date }))} label={s('newOutsideDate')} />
              </Td>
              <Td kind="edit">
                <CellText
                  value={draft.name}
                  onCommit={(name) => setDraft((d) => ({ ...d, name }))}
                  placeholder={s('newOutside')}
                  maxLength={MAX_LEN.desc}
                  label={s('newOutside')}
                />
              </Td>
              <Td kind="edit">
                <CellSelect
                  value={draftAccountId}
                  options={draft.goalId ? [{ value: draftAccountId, label: s('outsideGoalNone') }] : accountOptions(draftAccountId)}
                  disabled={draft.goalId !== ''}
                  minWidth={130}
                  onCommit={(accountId) => setDraft((d) => ({ ...d, accountId }))}
                  label={s('newOutsideAccount')}
                />
              </Td>
              <Td kind="edit">
                <CellSelect
                  value={draft.goalId}
                  options={goalChoices(state.goals, draft.goalId, s('outsideGoalNone'))}
                  minWidth={130}
                  onCommit={(goalId) => setDraft((d) => ({ ...d, goalId }))}
                  label={s('newOutsideGoal')}
                />
              </Td>
              <Td kind="edit">
                <CellNumber
                  value={draft.amount}
                  onCommit={(amount) => setDraft((d) => ({ ...d, amount }))}
                  blankZero
                  placeholder="0.00"
                  label={s('newOutsideAmount')}
                />
              </Td>
              <Td kind="edit">
                {/* Until it is touched, the currency is that of the chosen account. */}
                <CellSelect
                  value={draftCurrency(draft, ctx)}
                  options={CURRENCIES}
                  onCommit={(cur) => setDraft((d) => ({ ...d, cur }))}
                  mono
                  dense
                  label={s('newOutsideCurrency')}
                />
              </Td>
              <Td kind="edit" colSpan={second ? 3 : 2}>
                <CellText
                  value={draft.desc}
                  onCommit={(desc) => setDraft((d) => ({ ...d, desc }))}
                  placeholder={s('notesOptional')}
                  maxLength={MAX_LEN.notes}
                  label={s('newOutsideNotes')}
                />
              </Td>
              <Td kind="add">
                <AddButton />
              </Td>
            </AddRow>
          )}
          {[...outsideOf(month)]
            .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
            .map((o) => {
              const money = inBoth(o.amount, o.cur, undefined, o.date);
              return (
                <OutsideRow
                  key={o.id}
                  row={o}
                  inMain={money.main}
                  inSecond={money.second}
                  accounts={rowAccountOptions(visible, accounts, o.accountId)}
                  goals={goalChoices(state.goals, o.goalId ?? '', s('outsideGoalNone'))}
                  readOnly={readOnly}
                  actions={actions}
                />
              );
            })}
        </tbody>
      </SheetTable>
    </ExpandableCard>
  );
}

interface OutsideRowProps {
  row: OutsideExpense;
  inMain: number;
  inSecond: number | null;
  accounts: readonly AccountOption[];
  goals: readonly { value: string; label: string }[];
  readOnly: boolean;
  actions: Actions;
}

/** "No goal" plus the goals; a goal that no longer exists shows as a dash instead of its id. */
function goalChoices(goals: readonly Goal[], current: string, none: string): { value: string; label: string }[] {
  const options = [{ value: '', label: none }, ...goalOptions(goals)];
  return current === '' || options.some((o) => o.value === current) ? options : [...options, { value: current, label: '—' }];
}

const OutsideRow = memo(function OutsideRow({ row, inMain, inSecond, accounts, goals, readOnly, actions }: OutsideRowProps) {
  const { t } = useI18n();
  const s = useStrings(MES);
  const named = { name: row.name };
  return (
    <tr>
      <Td kind="edit">
        <CellDate value={row.date} onCommit={(date) => actions.patchOutside(row.id, { date })} readOnly={readOnly} tone="soft" label={s('dateOf', named)} />
      </Td>
      <Td kind="edit">
        <CellText
          value={row.name}
          onCommit={(name) => actions.patchOutside(row.id, { name })}
          commitOn="blur"
          readOnly={readOnly}
          maxLength={MAX_LEN.desc}
          label={s('description')}
        />
      </Td>
      <Td kind="edit">
        <CellSelect
          value={row.accountId}
          options={row.goalId ? [{ value: row.accountId, label: s('outsideGoalNone') }] : accounts}
          onCommit={(accountId) => actions.patchOutside(row.id, { accountId })}
          disabled={readOnly || !!row.goalId}
          tone="soft"
          label={s('accountOf', named)}
        />
      </Td>
      <Td kind="edit">
        <CellSelect
          value={row.goalId ?? ''}
          options={goals}
          onCommit={(goalId) => actions.patchOutside(row.id, { goalId: goalId || null })}
          disabled={readOnly}
          tone="soft"
          label={s('goalOf', named)}
        />
      </Td>
      <Td kind="edit">
        <CellNumber value={row.amount} onCommit={(amount) => actions.patchOutside(row.id, { amount })} readOnly={readOnly} label={s('amountOf', named)} />
      </Td>
      <Td kind="edit">
        <CellSelect
          value={row.cur}
          options={CURRENCIES}
          onCommit={(cur) => actions.patchOutside(row.id, { cur })}
          disabled={readOnly}
          mono
          dense
          label={s('currencyOf', named)}
        />
      </Td>
      <Td kind="num" nowrap medium>
        {f2(inMain)}
      </Td>
      {inSecond !== null && (
        <Td kind="num" nowrap tone="muted">
          {f2(inSecond)}
        </Td>
      )}
      <NotesCell value={row.desc} onCommit={(desc) => actions.patchOutside(row.id, { desc })} readOnly={readOnly} name={row.name} />
      <Td kind="action">
        {!readOnly && (
          <>
            <button
              type="button"
              className={styles.moveButton}
              onClick={() => actions.moveOutsideToBudget(row.id)}
              aria-label={s('moveToBudget', named)}
              title={s('moveToBudget', named)}
            >
              ↖
            </button>
            <DeleteButton kind="kindOutsideExpense" item={`${row.name} · ${f2(row.amount)} ${row.cur}`} onConfirm={() => actions.removeOutside(row.id)} label={t('deleteNamed', named)} />
          </>
        )}
      </Td>
    </tr>
  );
});
