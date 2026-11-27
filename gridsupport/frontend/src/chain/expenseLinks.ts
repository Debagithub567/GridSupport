import {PublicKey} from '@solana/web3.js';
import {cluster, programId} from './config';

export function expenseSupportLink(rider: string, expense: string): string {
  return `/expense/${new PublicKey(expense).toBase58()}?${new URLSearchParams({rider: new PublicKey(rider).toBase58(), cluster, program: programId.toBase58()})}`;
}
export function parseExpenseLink(search: string, pathname = ''): {rider: string; expense: string} | null {
  const params = new URLSearchParams(search);
  const pathExpense = pathname.startsWith('/expense/') ? pathname.slice('/expense/'.length) : '';
  if (!pathname.startsWith('/expense') && !params.has('rider') && !params.has('expense')) return null;
  for (const key of ['rider', 'expense', 'cluster', 'program']) {
    if (params.getAll(key).length > 1) throw new Error('This expense link contains conflicting parameters.');
  }
  if (params.get('cluster') !== cluster) throw new Error(`This expense link belongs to another network. Open the matching ${params.get('cluster') || ''} app.`);
  if (params.has('program') && params.get('program') !== programId.toBase58()) throw new Error('This expense link belongs to another GridSupport program.');
  try {
    const expense = new PublicKey(pathExpense || params.get('expense') || '').toBase58();
    if (pathExpense && params.has('expense') && params.get('expense') !== expense) throw new Error('Conflicting expense address.');
    const rider = params.has('rider') ? new PublicKey(params.get('rider') || '').toBase58() : '';
    return {rider, expense};
  } catch {throw new Error('This expense link has an invalid rider or expense address.');}
}
