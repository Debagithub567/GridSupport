import {safeCount} from './accounts';
import type {ChainSnapshot} from './accounts';
import type {FanReceipt} from './fanReceipts';

export type FundingTotals = {
  requiredCents: number;
  merchantCents: number;
  fanUnits: bigint;
  remainingCents: number;
  progress: number;
  extraCents: number;
  extraCount: number;
};

export function fundingTotals(snapshot: ChainSnapshot, receipts: FanReceipt[], scopedExpenseIds?: string[]): FundingTotals {
  const scope = scopedExpenseIds ? new Set(scopedExpenseIds) : null;
  const included = snapshot.expenses.filter(expense => !scope || scope.has(expense.address.toBase58()));
  const extra = scope ? snapshot.expenses.filter(expense => !scope.has(expense.address.toBase58())) : [];
  const required = included.reduce((sum, expense) => sum + expense.estimatedCostCents, 0n);
  const merchant = included.reduce((sum, expense) => sum + expense.committedCoverageCents, 0n);
  const fanUnits = [...new Map(receipts.filter(receipt => receipt.rider === snapshot.rider.toBase58() && (!scope || scope.has(receipt.expense))).map(receipt => [receipt.address, receipt])).values()]
    .reduce((sum, receipt) => sum + BigInt(receipt.amount), 0n);
  const remaining = required > merchant ? required - merchant : 0n;
  const requiredCents = safeCount(required, 'Racing budget');
  const merchantCents = safeCount(merchant, 'Merchant coverage');
  return {
    requiredCents, merchantCents, fanUnits,
    remainingCents: safeCount(remaining, 'Remaining budget'),
    progress: requiredCents ? Math.min(100, merchantCents / requiredCents * 100) : 0,
    extraCents: safeCount(extra.reduce((sum, expense) => sum + expense.estimatedCostCents, 0n), 'Additional expenses'),
    extraCount: extra.length,
  };
}
