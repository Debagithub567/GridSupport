import type {Program, BN} from '@anchor-lang/core';
import {PublicKey} from '@solana/web3.js';
import type {Gridsupport} from './gridsupport';
import type {ChainSnapshot} from './accounts';
import {safeCount} from './accounts';
import {expensePda, seasonPda, riderProfilePda, sponsorshipPda} from './pdas';

type RawExpense = {season: PublicKey; expenseId: BN; estimatedCostCents: BN; committedCoverageCents: BN;
  sponsorshipCount: BN; category: number; descriptionHash: number[]};

// Sharing uses only the original V1 account layouts. No mint, Contribution or Delivery reads.
export async function fetchSharedExpense(program: Program<Gridsupport>, link: {expense: string; rider: string}): Promise<ChainSnapshot> {
  const connection = program.provider.connection;
  const read = async <T,>(type: string, key: PublicKey, missing: string): Promise<T> => {
    const info = await connection.getAccountInfo(key, 'confirmed');
    if (!info) throw new Error(missing);
    if (!info.owner.equals(program.programId)) throw new Error(`The linked ${type} account has the wrong program owner.`);
    try {return program.coder.accounts.decode<T>(type, info.data);}
    catch {throw new Error(`The linked account is not a valid ${type}.`);}
  };
  const deployed = await connection.getAccountInfo(program.programId, 'confirmed');
  if (!deployed?.executable) throw new Error('GridSupport is not deployed on this network.');
  const address = new PublicKey(link.expense);
  const raw = await read<RawExpense>('expense', address, 'This expense does not exist on the selected network.');
  const season = await read<{rider: PublicKey; budgetCents: BN; titleHash: number[]; status: number; expenseCount: BN}>(
    'season', raw.season, 'The expense’s racing season is missing.');
  const rider = season.rider;
  if (link.rider && link.rider !== rider.toBase58()) throw new Error('This expense does not belong to the rider in the link.');
  const profileAddress = riderProfilePda(rider);
  const profile = await read<{rider: PublicKey}>('riderProfile', profileAddress, 'The expense’s rider profile is missing.');
  const expenseId = BigInt(raw.expenseId.toString());
  if (!profile.rider.equals(rider) || !raw.season.equals(seasonPda(profileAddress)) ||
    !address.equals(expensePda(raw.season, expenseId)) || expenseId >= BigInt(season.expenseCount.toString()))
    throw new Error('The expense, season and rider accounts do not form a valid relationship.');
  const sponsorshipCount = BigInt(raw.sponsorshipCount.toString());
  const count = safeCount(sponsorshipCount, 'Sponsorship count');
  if (count > 1000) throw new Error('This expense has more sponsorships than this view can load.');
  const sponsorships = [];
  for (let start = 0; start < count; start += 100) {
    const keys = Array.from({length: Math.min(100, count - start)}, (_, i) => sponsorshipPda(address, BigInt(start + i)));
    const infos = await connection.getMultipleAccountsInfo(keys, 'confirmed');
    for (let i = 0; i < keys.length; i++) {
      const info = infos[i];
      if (!info || !info.owner.equals(program.programId)) throw new Error('A sponsorship could not be verified. Refresh to try again.');
      const paid = program.coder.accounts.decode<{expense: PublicKey; merchant: PublicKey; sponsorshipId: BN; amountCents: BN; createdAt: BN}>('sponsorship', info.data);
      if (!paid.expense.equals(address) || BigInt(paid.sponsorshipId.toString()) !== BigInt(start + i)) throw new Error('A sponsorship does not belong to this expense.');
      sponsorships.push({address: keys[i], expense: address, merchant: paid.merchant,
        sponsorshipId: BigInt(paid.sponsorshipId.toString()), amountCents: BigInt(paid.amountCents.toString()), createdAt: BigInt(paid.createdAt.toString())});
    }
  }
  const estimatedCostCents = BigInt(raw.estimatedCostCents.toString());
  const committedCoverageCents = BigInt(raw.committedCoverageCents.toString());
  if (committedCoverageCents > estimatedCostCents || sponsorships.reduce((sum, item) => sum + item.amountCents, 0n) !== committedCoverageCents)
    throw new Error('Expense progress changed while loading or could not be verified. Refresh to try again.');
  return {rider, profileAddress, profileExists: true, seasonAddress: raw.season, seasonExists: true,
    seasonBudgetCents: BigInt(season.budgetCents.toString()), seasonTitleHash: Array.from(season.titleHash), seasonStatus: season.status,
    expenses: [{address, expenseId, estimatedCostCents, committedCoverageCents, sponsorshipCount, category: raw.category,
      descriptionHash: Array.from(raw.descriptionHash), sponsorships}]};
}
