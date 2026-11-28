import {BN, BorshInstructionCoder} from '@anchor-lang/core';
import type {Program} from '@anchor-lang/core';
import {PublicKey, SystemProgram, Transaction} from '@solana/web3.js';
import type {Connection, AccountInfo} from '@solana/web3.js';
import {ASSOCIATED_TOKEN_PROGRAM_ID, TOKEN_PROGRAM_ID, createAssociatedTokenAccountIdempotentInstruction,
  getAssociatedTokenAddressSync, getMint, unpackAccount} from '@solana/spl-token';
import type {Gridsupport} from './gridsupport';
import type {RiderSend} from './riderTransactions';
import {riderProfilePda, seasonPda, contributionPda} from './pdas';
import {cluster} from './config';

export const MOCK_USDC_DECIMALS = 6;
export const LOCAL_MOCK_USDC_MINT = new PublicKey(new Uint8Array(32).fill(77));
export const DEVNET_MOCK_USDC_MINT = new PublicKey('Eu5ZdwKKpSNej1koShWYBm7SKoPE2utvtb3yLWSjRxf1');
export const approvedMockMint = cluster === 'localnet' ? LOCAL_MOCK_USDC_MINT : DEVNET_MOCK_USDC_MINT;
const U64_MAX = (1n << 64n) - 1n;
const GENESIS = {devnet: 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG', localnet: null};
type PendingPayment = {signature: string; receipt: string; lastValidBlockHeight: number};
const pendingMemory = new Map<string, PendingPayment>();
const pendingKey = (fan: PublicKey) => `gridsupport-payment:${cluster}:${fan.toBase58()}`;
function pendingPayment(fan: PublicKey, value?: PendingPayment | null): PendingPayment | null {
  const key = pendingKey(fan);
  if (value !== undefined) {
    if (value) pendingMemory.set(key, value); else pendingMemory.delete(key);
    try {if (value) localStorage.setItem(key, JSON.stringify(value)); else localStorage.removeItem(key);} catch {}
    return value;
  }
  try {return JSON.parse(localStorage.getItem(key) || 'null') || pendingMemory.get(key) || null;} catch {return pendingMemory.get(key) || null;}
}

export function fanError(reason: unknown): string {
  const message = reason instanceof Error ? reason.message : String(reason);
  if (/reject|declin|User denied|cancel/i.test(message)) return 'Wallet approval was rejected. No payment was submitted.';
  // Preserve token-specific errors; the generic Rider formatter labels all
  // "insufficient" errors as SOL, including insufficient gsUSDC.
  return message || 'Payment could not be verified. Refresh before retrying.';
}

async function verifyNetwork(connection: Connection) {
  if (GENESIS[cluster] && await connection.getGenesisHash() !== GENESIS[cluster])
    throw new Error('Incorrect network: this payment requires Solana Devnet.');
}

async function resolvePending(ctx: FanTransactionContext) {
  const pending = pendingPayment(ctx.fan);
  if (!pending) return;
  const [status, receipt] = await Promise.all([
    ctx.connection.getSignatureStatuses([pending.signature], {searchTransactionHistory: true}),
    ctx.connection.getAccountInfo(new PublicKey(pending.receipt), 'confirmed'),
  ]);
  if (receipt?.owner.equals(ctx.program.programId)) {
    pendingPayment(ctx.fan, null);
    throw new Error(`Previous payment ${pending.signature} has a persistent receipt ${pending.receipt}. Refresh completed support before making another payment.`);
  }
  const result = status.value[0];
  if (result?.err || (!result && await ctx.connection.getBlockHeight('confirmed') > pending.lastValidBlockHeight)) {
    pendingPayment(ctx.fan, null);
    return;
  }
  throw new Error(`Payment ${pending.signature} is still unresolved; receipt ${pending.receipt}. Check its Explorer status and refresh. Do not submit another payment.`);
}
export type FanProgress = {stage: 'awaiting-wallet' | 'submitted' | 'confirming' | 'verifying' | 'confirmed'; signature?: string};
export type TokenBalances = {fan: bigint; rider: bigint | null; riderAta: PublicKey; fanAta: PublicKey | null; fanAtaExists: boolean};
export type FanTransactionContext = {program: Program<Gridsupport>; connection: Connection; fan: PublicKey;
  send: RiderSend; onProgress: (value: FanProgress) => void};
export type FanTransactionResult = {signature: string; rider: PublicKey; source: PublicKey; amount: bigint; balances: TokenBalances; receipt: PublicKey; expense: PublicKey | null};

export function parseMockUsdc(value: string): bigint {
  const raw = value.trim();
  if (!/^\d+(\.\d{1,6})?$/.test(raw)) throw new Error('Enter a positive mock-USDC amount with at most six decimal places.');
  const [whole, fraction = ''] = raw.split('.');
  const amount = BigInt(whole) * 1_000_000n + BigInt(fraction.padEnd(6, '0') || '0');
  if (amount <= 0n || amount > U64_MAX) throw new Error('Enter a valid positive mock-USDC amount.');
  return amount;
}

export function formatMockUsdc(amount: bigint): string {
  const whole = amount / 1_000_000n;
  const fraction = (amount % 1_000_000n).toString().padStart(6, '0').replace(/0+$/, '');
  return `${whole}${fraction ? `.${fraction}` : ''} gsUSDC`;
}

function decodeToken(address: PublicKey, info: AccountInfo<Buffer>) {
  if (!info.owner.equals(TOKEN_PROGRAM_ID)) throw new Error('Token account uses the wrong token program.');
  return unpackAccount(address, info, TOKEN_PROGRAM_ID);
}

async function readApprovedMint(connection: Connection) {
  try {
    const mint = await getMint(connection, approvedMockMint, 'confirmed', TOKEN_PROGRAM_ID);
    if (mint.decimals !== MOCK_USDC_DECIMALS) throw new Error('The approved gsUSDC mint must have six decimals.');
    return mint;
  } catch (reason) {
    if (reason instanceof Error && /TokenAccountNotFound|TokenInvalidAccountOwner|TokenInvalidAccountSize/.test(reason.name))
      throw new Error('The configured gsUSDC mint is missing or is not a standard SPL mint on this network.');
    throw reason;
  }
}

async function tokenAccounts(connection: Connection, fan: PublicKey, mint: PublicKey) {
  const response = await connection.getTokenAccountsByOwner(fan, {mint}, 'confirmed');
  return response.value.map(({pubkey, account}) => {
    const decoded = decodeToken(pubkey, account);
    if (!decoded.owner.equals(fan) || !decoded.mint.equals(mint)) throw new Error('Fan token account has the wrong owner or mint.');
    return {address: pubkey, amount: decoded.amount};
  });
}

async function riderToken(connection: Connection, rider: PublicKey, mint: PublicKey) {
  const address = getAssociatedTokenAddressSync(mint, rider, false, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID);
  const info = await connection.getAccountInfo(address, 'confirmed');
  if (!info) return {address, amount: null};
  const account = decodeToken(address, info);
  if (!account.owner.equals(rider) || !account.mint.equals(mint)) throw new Error('Rider ATA has the wrong owner or mint.');
  return {address, amount: account.amount};
}

export async function fetchTokenBalances(connection: Connection, fan: PublicKey | null, rider: PublicKey): Promise<TokenBalances> {
  await verifyNetwork(connection);
  if (!approvedMockMint) throw new Error('No approved mock-USDC mint is configured for this network.');
  const mint = await readApprovedMint(connection);
  if (mint.decimals !== MOCK_USDC_DECIMALS) throw new Error('The approved mock-USDC mint must have six decimals.');
  const [sources, destination] = await Promise.all([
    fan ? tokenAccounts(connection, fan, approvedMockMint) : Promise.resolve([]),
    riderToken(connection, rider, approvedMockMint),
  ]);
  const fanAta = fan ? getAssociatedTokenAddressSync(approvedMockMint, fan, false, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID) : null;
  return {fan: sources.reduce((sum, account) => sum + account.amount, 0n), rider: destination.amount, riderAta: destination.address,
    fanAta, fanAtaExists: !!fanAta && sources.some(account => account.address.equals(fanAta))};
}

export async function prepareFanTokenAccount(ctx: FanTransactionContext): Promise<{signature: string; address: PublicKey}> {
  await verifyNetwork(ctx.connection);
  const mint = await readApprovedMint(ctx.connection);
  if (mint.decimals !== MOCK_USDC_DECIMALS) throw new Error('The approved gsUSDC mint must have six decimals.');
  const address = getAssociatedTokenAddressSync(approvedMockMint, ctx.fan, false, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID);
  const existing = await ctx.connection.getAccountInfo(address, 'confirmed');
  if (existing) {
    const account = decodeToken(address, existing);
    if (!account.owner.equals(ctx.fan) || !account.mint.equals(approvedMockMint)) throw new Error('Fan token account has the wrong owner or mint.');
    throw new Error('The Fan gsUSDC token account already exists. Refresh token accounts.');
  }
  const {blockhash, lastValidBlockHeight} = await ctx.connection.getLatestBlockhash('confirmed');
  const transaction = new Transaction({feePayer: ctx.fan, blockhash, lastValidBlockHeight}).add(
    createAssociatedTokenAccountIdempotentInstruction(ctx.fan, address, ctx.fan, approvedMockMint, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID));
  ctx.onProgress({stage: 'awaiting-wallet'});
  const signature = await ctx.send(transaction, ctx.connection);
  ctx.onProgress({stage: 'submitted', signature});
  ctx.onProgress({stage: 'confirming', signature});
  const confirmation = await ctx.connection.confirmTransaction({signature, blockhash, lastValidBlockHeight}, 'confirmed');
  if (confirmation.value.err) throw new Error(`Transaction ${signature} failed: ${JSON.stringify(confirmation.value.err)}`);
  ctx.onProgress({stage: 'verifying', signature});
  const info = await ctx.connection.getAccountInfo(address, 'confirmed');
  if (!info) throw new Error(`Transaction ${signature} confirmed, but the token account could not be verified. Refresh before retrying.`);
  const account = decodeToken(address, info);
  if (!account.owner.equals(ctx.fan) || !account.mint.equals(approvedMockMint)) throw new Error('Fan token account has the wrong owner or mint.');
  ctx.onProgress({stage: 'confirmed', signature});
  return {signature, address};
}

function metaAmount(balances: readonly {accountIndex: number; mint: string; uiTokenAmount: {amount: string}}[] | null | undefined,
  index: number, mint: PublicKey): bigint | null {
  const entry = balances?.find(balance => balance.accountIndex === index && balance.mint === mint.toBase58());
  return entry ? BigInt(entry.uiTokenAmount.amount) : null;
}

export async function contributeDirect(ctx: FanTransactionContext, rider: PublicKey, amount: bigint, expense: PublicKey | null = null): Promise<FanTransactionResult> {
  if (amount <= 0n || amount > U64_MAX) throw new Error('Enter a valid positive mock-USDC amount.');
  if (ctx.fan.equals(rider)) throw new Error('Connect a separate Fan wallet, not the selected Rider wallet.');
  await verifyNetwork(ctx.connection);
  await resolvePending(ctx);
  if (!approvedMockMint) throw new Error('No approved mock-USDC mint is configured for this network.');
  const mint = await readApprovedMint(ctx.connection);
  if (mint.decimals !== MOCK_USDC_DECIMALS) throw new Error('The approved mock-USDC mint must have six decimals.');
  const profile = riderProfilePda(rider);
  const profileInfo = await ctx.connection.getAccountInfo(profile, 'confirmed');
  if (!profileInfo || !profileInfo.owner.equals(ctx.program.programId)) throw new Error('Load a rider with a valid on-chain RiderProfile.');
  const decodedProfile = ctx.program.coder.accounts.decode<{rider: PublicKey}>('riderProfile', profileInfo.data);
  if (!decodedProfile.rider.equals(rider)) throw new Error('The RiderProfile does not match the selected rider.');
  const sources = await tokenAccounts(ctx.connection, ctx.fan, approvedMockMint);
  const source = sources.find(account => account.amount >= amount);
  if (!source) throw new Error(!sources.length ? 'Your Fan wallet has no gsUSDC token account. Give the authorized test-token issuer this wallet public address; their setup creates and funds it.' :
    sources.every(account => account.amount === 0n) ? 'Your gsUSDC balance is zero. Ask the authorized test-token issuer to fund this Fan wallet.' :
    'Insufficient gsUSDC balance in one Fan token account. Ask the authorized test-token issuer to top it up.');
  const destination = await riderToken(ctx.connection, rider, approvedMockMint);
  const nonceBytes = crypto.getRandomValues(new Uint8Array(8));
  const nonce = new DataView(nonceBytes.buffer).getBigUint64(0, true);
  const receipt = contributionPda(ctx.fan, nonce);
  const instruction = await ctx.program.methods.contributeDirect(new BN(amount.toString()), new BN(nonce.toString())).accountsStrict({
    fan: ctx.fan, riderProfile: profile, mockUsdcMint: approvedMockMint, fanTokenAccount: source.address,
    riderTokenAccount: destination.address, tokenProgram: TOKEN_PROGRAM_ID,
    season: expense ? seasonPda(profile) : null, expense, contribution: receipt, systemProgram: SystemProgram.programId,
  }).instruction();
  const {blockhash, lastValidBlockHeight} = await ctx.connection.getLatestBlockhash('confirmed');
  const transaction = new Transaction({feePayer: ctx.fan, blockhash, lastValidBlockHeight});
  if (destination.amount === null) transaction.add(createAssociatedTokenAccountIdempotentInstruction(
    ctx.fan, destination.address, rider, approvedMockMint, TOKEN_PROGRAM_ID, ASSOCIATED_TOKEN_PROGRAM_ID));
  transaction.add(instruction);
  const [sol, receiptRent, ataRent, fee] = await Promise.all([
    ctx.connection.getBalance(ctx.fan, 'confirmed'), ctx.connection.getMinimumBalanceForRentExemption(226),
    destination.amount === null ? ctx.connection.getMinimumBalanceForRentExemption(165) : Promise.resolve(0),
    ctx.connection.getFeeForMessage(transaction.compileMessage(), 'confirmed'),
  ]);
  if (fee.value === null) throw new Error('RPC could not estimate the transaction fee. Refresh before signing.');
  if (sol < receiptRent + ataRent + fee.value) throw new Error('Insufficient Devnet SOL for contribution receipt rent, token account creation and transaction fees.');
  ctx.onProgress({stage: 'awaiting-wallet'});
  const signature = await ctx.send(transaction, ctx.connection);
  pendingPayment(ctx.fan, {signature, receipt: receipt.toBase58(), lastValidBlockHeight});
  ctx.onProgress({stage: 'submitted', signature});
  ctx.onProgress({stage: 'confirming', signature});
  let chainError: unknown = null;
  try {
    const confirmation = await ctx.connection.confirmTransaction({signature, blockhash, lastValidBlockHeight}, 'confirmed');
    chainError = confirmation.value.err;
  } catch {
    // A timeout is not a failed payment. Recover status, then still require
    // exact transaction metadata and the receipt below.
    const status = await ctx.connection.getSignatureStatuses([signature], {searchTransactionHistory: true}).catch(() => null);
    const result = status?.value[0];
    chainError = result?.err;
    if (!chainError && result?.confirmationStatus !== 'confirmed' && result?.confirmationStatus !== 'finalized')
      throw new Error(`Payment ${signature} confirmation is unresolved. Receipt: ${receipt.toBase58()}. Refresh and check Explorer before retrying; no second payment will be submitted while unresolved.`);
  }
  if (chainError) {
    pendingPayment(ctx.fan, null);
    throw new Error(`Transaction ${signature} failed on-chain: ${JSON.stringify(chainError)}`);
  }
  ctx.onProgress({stage: 'verifying', signature});

  // Signature-bound token balance metadata proves this transaction's exact
  // debit/credit even if other transfers alter the accounts concurrently.
  for (let attempt = 0; attempt < 5; attempt++) {
    try {
      const record = await ctx.connection.getTransaction(signature, {commitment: 'confirmed', maxSupportedTransactionVersion: 0});
      if (record?.meta && !record.meta.err) {
        if (!('accountKeys' in record.transaction.message)) throw new Error('Expected the submitted legacy transaction.');
        const message = record.transaction.message;
        const keys = message.accountKeys;
        const submitted = message.instructions.some(ix => {
          if (!keys[ix.programIdIndex]?.equals(ctx.program.programId) || ix.accounts.length !== instruction.keys.length ||
            !instruction.keys.every((account, index) => keys[ix.accounts[index]]?.equals(account.pubkey))) return false;
          const decoded = new BorshInstructionCoder(ctx.program.idl).decode(ix.data, 'base58');
          const args = decoded?.data as {amount?: BN; nonce?: BN} | undefined;
          return decoded?.name === 'contributeDirect' && args?.amount?.toString() === amount.toString() &&
            args?.nonce?.toString() === nonce.toString() && ix.accounts[0] < message.header.numRequiredSignatures;
        });
        if (!submitted) throw new Error('Confirmed transaction does not contain the submitted payment instruction.');
        const sourceIndex = keys.findIndex(key => key.equals(source.address));
        const destinationIndex = keys.findIndex(key => key.equals(destination.address));
        const sourceBefore = metaAmount(record.meta.preTokenBalances, sourceIndex, approvedMockMint);
        const sourceAfter = metaAmount(record.meta.postTokenBalances, sourceIndex, approvedMockMint);
        const destinationBefore = metaAmount(record.meta.preTokenBalances, destinationIndex, approvedMockMint) ?? (destination.amount === null ? 0n : null);
        const destinationAfter = metaAmount(record.meta.postTokenBalances, destinationIndex, approvedMockMint);
        if (sourceBefore !== null && sourceAfter !== null && destinationBefore !== null && destinationAfter !== null &&
          sourceBefore - sourceAfter === amount && destinationAfter - destinationBefore === amount) {
          const sourceInfo = await ctx.connection.getAccountInfo(source.address, 'confirmed');
          if (!sourceInfo) throw new Error('The fan source token account is no longer available.');
          const currentSource = decodeToken(source.address, sourceInfo);
          if (!currentSource.owner.equals(ctx.fan) || !currentSource.mint.equals(approvedMockMint)) {
            throw new Error('The fan source token account changed owner or mint.');
          }
          const balances = await fetchTokenBalances(ctx.connection, ctx.fan, rider);
          const receiptInfo = await ctx.connection.getAccountInfo(receipt, 'confirmed');
          if (!receiptInfo?.owner.equals(ctx.program.programId)) throw new Error('Contribution receipt is unavailable.');
          const paid = ctx.program.coder.accounts.decode<{fan: PublicKey; rider: PublicKey; expense: PublicKey;
            mint: PublicKey; source: PublicKey; recipient: PublicKey; amount: BN; nonce: BN; decimals: number}>('contribution', receiptInfo.data);
          if (!paid.fan.equals(ctx.fan) || !paid.rider.equals(rider) || !paid.expense.equals(expense || PublicKey.default) ||
            !paid.mint.equals(approvedMockMint) || !paid.source.equals(source.address) || !paid.recipient.equals(destination.address) ||
            BigInt(paid.amount.toString()) !== amount || BigInt(paid.nonce.toString()) !== nonce || paid.decimals !== mint.decimals) {
            throw new Error('Contribution receipt does not match the payment.');
          }
          if (balances.rider !== null) {
            pendingPayment(ctx.fan, null);
            ctx.onProgress({stage: 'confirmed', signature});
            return {signature, rider, source: source.address, amount, balances, receipt, expense};
          }
        }
      }
    } catch {
      // Confirmed transaction metadata or account reads can briefly lag.
    }
    if (attempt < 4) await new Promise(resolve => setTimeout(resolve, 400));
  }
  throw new Error(`Transaction ${signature} confirmed, but its token debit, credit and receipt could not be verified. Refresh token accounts before retrying.`);
}
