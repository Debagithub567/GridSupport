import type {Program, BN} from '@anchor-lang/core';
import {getAssociatedTokenAddressSync, getMint, TOKEN_PROGRAM_ID} from '@solana/spl-token';
import {PublicKey} from '@solana/web3.js';
import type {Connection} from '@solana/web3.js';
import type {Gridsupport} from './gridsupport';
import {approvedMockMint, MOCK_USDC_DECIMALS} from './fanTransactions';
import {contributionPda} from './pdas';

export type FanReceipt = {address: string; rider: string; fan: string; expense: string; mint: string;
  source: string; recipient: string; amount: string; decimals: number; receivedAt: string};
type RawContribution = {fan: PublicKey; rider: PublicKey; expense: PublicKey; mint: PublicKey; source: PublicKey;
  recipient: PublicKey; amount: BN; nonce: BN; receivedAt: BN; decimals: number; bump: number};

// Persistent receipts replace browser-local caches and bounded transaction-history scans.
// Only this program can create these immutable accounts, atomically with transfer.
export async function verifiedFanReceipts(connection: Connection, program: Program<Gridsupport>, rider: PublicKey): Promise<FanReceipt[]> {
  const mint = await getMint(connection, approvedMockMint, 'confirmed', TOKEN_PROGRAM_ID);
  if (mint.decimals !== MOCK_USDC_DECIMALS) throw new Error('Configured gsUSDC mint decimals do not match.');
  const size = program.coder.accounts.size('contribution');
  const records = await connection.getProgramAccounts(program.programId, {commitment: 'confirmed', filters: [
    {dataSize: size}, {memcmp: program.coder.accounts.memcmp('contribution')},
    {memcmp: {offset: 40, bytes: rider.toBase58()}},
  ]});
  const destination = getAssociatedTokenAddressSync(approvedMockMint, rider);
  return records.map(({pubkey, account}) => {
    if (!account.owner.equals(program.programId) || account.data.length !== size) throw new Error('Invalid contribution account owner or size.');
    const paid = program.coder.accounts.decode<RawContribution>('contribution', account.data);
    const nonce = BigInt(paid.nonce.toString());
    const nonceBytes = new Uint8Array(8);
    new DataView(nonceBytes.buffer).setBigUint64(0, nonce, true);
    const [expected, bump] = PublicKey.findProgramAddressSync([
      new TextEncoder().encode('contribution'), paid.fan.toBytes(), nonceBytes,
    ], program.programId);
    if (!pubkey.equals(contributionPda(paid.fan, nonce)) || !pubkey.equals(expected) || paid.bump !== bump ||
      !paid.rider.equals(rider) || !paid.mint.equals(approvedMockMint) || !paid.recipient.equals(destination) ||
      paid.decimals !== mint.decimals || BigInt(paid.amount.toString()) <= 0n) {
      throw new Error('Contribution receipt does not match its rider, mint or canonical address.');
    }
    return {address: pubkey.toBase58(), rider: rider.toBase58(), fan: paid.fan.toBase58(),
      expense: paid.expense.equals(PublicKey.default) ? '' : paid.expense.toBase58(), mint: paid.mint.toBase58(),
      source: paid.source.toBase58(), recipient: paid.recipient.toBase58(), amount: paid.amount.toString(),
      decimals: paid.decimals, receivedAt: paid.receivedAt.toString()};
  }).sort((a, b) => a.address.localeCompare(b.address));
}

export const completedContributionCount = (receipts: FanReceipt[], fan: string): number =>
  new Set(receipts.filter(receipt => receipt.fan === fan && BigInt(receipt.amount) > 0n).map(receipt => receipt.address)).size;
