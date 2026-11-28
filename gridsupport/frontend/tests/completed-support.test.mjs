import test from 'node:test';
import assert from 'node:assert/strict';
import {BN} from '@anchor-lang/core';
import {Connection, Keypair, PublicKey, SystemProgram} from '@solana/web3.js';
import {MintLayout, AccountLayout, MINT_SIZE, ACCOUNT_SIZE, TOKEN_PROGRAM_ID, getAssociatedTokenAddressSync} from '@solana/spl-token';
import {createGridProgram} from '../src/chain/program.ts';
import {riderProfilePda, contributionPda} from '../src/chain/pdas.ts';
import {approvedMockMint, contributeDirect} from '../src/chain/fanTransactions.ts';
import {verifiedFanReceipts, completedContributionCount} from '../src/chain/fanReceipts.ts';
import {expenseSupportLink, parseExpenseLink} from '../src/chain/expenseLinks.ts';

async function paymentFixture({failConfirmation = false, tamperReceipt = false, missingReceipt = false, wrongCredit = false, wrongInstruction = false, timeout = false, unresolved = false} = {}) {
  const connection = new Connection('http://127.0.0.1:8899', 'confirmed');
  const program = createGridProgram(connection);
  const fan = Keypair.generate().publicKey, rider = Keypair.generate().publicKey, expense = Keypair.generate().publicKey;
  const source = getAssociatedTokenAddressSync(approvedMockMint, fan), destination = getAssociatedTokenAddressSync(approvedMockMint, rider);
  const accounts = new Map();
  const info = (data, owner) => ({data, owner, lamports: 10000000, executable: false, rentEpoch: 0});
  const mint = Buffer.alloc(MINT_SIZE);
  MintLayout.encode({mintAuthorityOption: 0, mintAuthority: PublicKey.default, supply: 10000000n, decimals: 6,
    isInitialized: true, freezeAuthorityOption: 0, freezeAuthority: PublicKey.default}, mint);
  accounts.set(approvedMockMint.toBase58(), info(mint, TOKEN_PROGRAM_ID));
  accounts.set(riderProfilePda(rider).toBase58(), info(await program.coder.accounts.encode('riderProfile', {rider, bump: 0}), program.programId));
  const token = (owner, amount) => {
    const data = Buffer.alloc(ACCOUNT_SIZE);
    AccountLayout.encode({mint: approvedMockMint, owner, amount, delegateOption: 0, delegate: PublicKey.default, state: 1,
      isNativeOption: 0, isNative: 0n, delegatedAmount: 0n, closeAuthorityOption: 0, closeAuthority: PublicKey.default}, data);
    return info(data, TOKEN_PROGRAM_ID);
  };
  accounts.set(source.toBase58(), token(fan, 10000000n)); accounts.set(destination.toBase58(), token(rider, 0n));
  connection.getAccountInfo = async key => accounts.get(key.toBase58()) || null;
  connection.getTokenAccountsByOwner = async () => ({value: [{pubkey: source, account: accounts.get(source.toBase58())}]});
  connection.getBalance = async () => 10000000;
  connection.getMinimumBalanceForRentExemption = async () => 1800000;
  connection.getFeeForMessage = async () => ({value: 5000});
  connection.getSignatureStatuses = async () => ({value: [unresolved ? null : {err: null, confirmationStatus: 'confirmed'}]});
  connection.getBlockHeight = async () => 100;
  connection.getLatestBlockhash = async () => ({blockhash: Keypair.generate().publicKey.toBase58(), lastValidBlockHeight: 123});
  let sent, receipt, receiptReads = 0;
  const stages = [];
  connection.confirmTransaction = async () => {
    if (failConfirmation) return {value: {err: {InstructionError: [0, 'Custom']}}};
    const ix = sent.instructions.at(-1);
    const amount = ix.data.readBigUInt64LE(8), nonce = ix.data.readBigUInt64LE(16);
    receipt = contributionPda(fan, nonce);
    const [, bump] = PublicKey.findProgramAddressSync([Buffer.from('contribution'), fan.toBuffer(), ix.data.subarray(16,24)], program.programId);
    if (!missingReceipt && !unresolved) accounts.set(receipt.toBase58(), info(await program.coder.accounts.encode('contribution', {
      fan, rider, expense: tamperReceipt ? Keypair.generate().publicKey : expense, mint: approvedMockMint, source, recipient: destination,
      amount: new BN(amount.toString()), nonce: new BN(nonce.toString()), receivedAt: new BN(123), decimals: 6, bump,
    }), program.programId));
    accounts.set(source.toBase58(), token(fan, 10000000n - amount));
    accounts.set(destination.toBase58(), token(rider, amount));
    if (timeout || unresolved) throw new Error('confirmation timeout');
    return {value: {err: null}};
  };
  connection.getTransaction = async () => {
    receiptReads++;
    const message = sent.compileMessage();
    if (wrongInstruction) message.instructions[0].programIdIndex = 0;
    const sourceIndex = message.accountKeys.findIndex(key => key.equals(source));
    const recipientIndex = message.accountKeys.findIndex(key => key.equals(destination));
    const balance = (accountIndex, owner, amount) => ({accountIndex, owner: owner.toBase58(), mint: approvedMockMint.toBase58(), uiTokenAmount: {amount: amount.toString(), decimals: 6}});
    return {transaction: {message}, meta: {err: null,
      preTokenBalances: [balance(sourceIndex, fan, 10000000n), balance(recipientIndex, rider, 0n)],
      postTokenBalances: [balance(sourceIndex, fan, 8765568n), balance(recipientIndex, rider, wrongCredit ? 1n : 1234432n)]}};
  };
  connection.getProgramAccounts = async (_id, options) => {
    assert.equal(options.commitment, 'confirmed');
    assert.ok(options.filters.some(filter => filter.memcmp?.offset === 40 && filter.memcmp.bytes === rider.toBase58()));
    return receipt && accounts.has(receipt.toBase58()) ? [{pubkey: receipt, account: accounts.get(receipt.toBase58())}] : [];
  };
  const ctx = {program, connection, fan, send: async tx => {sent = tx; return '2'.repeat(88);}, onProgress: value => stages.push(value.stage)};
  return {ctx, rider, expense, fan, program, connection, stages, accounts, receiptReads: () => receiptReads};
}

test('Fan payment succeeds only after exact confirmed debit/credit and matching persistent receipt', async () => {
  const f = await paymentFixture();
  const result = await contributeDirect(f.ctx, f.rider, 1234432n, f.expense);
  assert.equal(result.amount, 1234432n);
  assert.deepEqual(f.stages, ['awaiting-wallet', 'submitted', 'confirming', 'verifying', 'confirmed']);
  const receipts = await verifiedFanReceipts(f.connection, f.program, f.rider);
  assert.equal(receipts[0].expense, f.expense.toBase58());
  assert.equal(receipts[0].address, result.receipt.toBase58());
  assert.equal(completedContributionCount([...receipts, ...receipts], f.fan.toBase58()), 1);
  assert.equal(completedContributionCount(receipts, Keypair.generate().publicKey.toBase58()), 0);
  f.accounts.set(result.receipt.toBase58(), {...f.accounts.get(result.receipt.toBase58()), owner: SystemProgram.programId});
  await assert.rejects(verifiedFanReceipts(f.connection, f.program, f.rider), /owner/);
});

test('failed confirmation never reaches receipt verification or completed status', async () => {
  const f = await paymentFixture({failConfirmation: true});
  await assert.rejects(contributeDirect(f.ctx, f.rider, 1234432n, f.expense), /failed/);
  assert.equal(f.receiptReads(), 0); assert.ok(!f.stages.includes('confirmed'));
});

for (const invalid of ['tamperReceipt', 'missingReceipt', 'wrongCredit', 'wrongInstruction']) {
  test(`${invalid} cannot mark a token payment received`, async () => {
    const f = await paymentFixture({[invalid]: true});
    await assert.rejects(contributeDirect(f.ctx, f.rider, 1234432n, f.expense), /could not be verified/);
    assert.ok(!f.stages.includes('confirmed'));
  });
}

test('expense links carry canonical public identities and reject malformed or other-network links', () => {
  const rider = Keypair.generate().publicKey.toBase58(), expense = Keypair.generate().publicKey.toBase58();
  const link = expenseSupportLink(rider, expense);
  assert.deepEqual(parseExpenseLink(new URL(link, 'https://example.test').search, new URL(link, 'https://example.test').pathname), {rider, expense});
  assert.equal(parseExpenseLink(''), null);
  assert.throws(() => parseExpenseLink('?cluster=mainnet-beta&rider=x&expense=y'), /another network/);
  assert.throws(() => parseExpenseLink('?cluster=localnet&rider=x&expense=y'), /invalid/);
});


test('confirmation timeout recovers a verified payment without resubmission', async () => {
  const f = await paymentFixture({timeout: true});
  const result = await contributeDirect(f.ctx, f.rider, 1234432n, f.expense);
  assert.equal(result.amount, 1234432n);
  assert.ok(f.stages.includes('confirmed'));
});

test('unresolved payment is persisted across reload and blocks a second wallet prompt', async () => {
  const saved = new Map();
  globalThis.localStorage = {getItem: key => saved.get(key) || null, setItem: (key, value) => saved.set(key, value), removeItem: key => saved.delete(key)};
  try {
    const f = await paymentFixture({unresolved: true});
    await assert.rejects(contributeDirect(f.ctx, f.rider, 1234432n, f.expense), /unresolved/);
    assert.equal(saved.size, 1);
    let prompted = false;
    // A fresh module instance has no in-memory pending cache: use persisted data.
    const fresh = await import('../src/chain/fanTransactions.ts?reload');
    await assert.rejects(fresh.contributeDirect({...f.ctx, send: async () => {prompted = true;}}, f.rider, 1234432n, f.expense), /still unresolved/);
    assert.equal(prompted, false);
    assert.ok(!f.stages.includes('confirmed'));
  } finally {delete globalThis.localStorage;}
});

test('wallet rejection leaves no receipt or completed recognition', async () => {
  const f = await paymentFixture();
  await assert.rejects(contributeDirect({...f.ctx, send: async () => {throw new Error('User rejected');}}, f.rider, 1234432n, f.expense), /rejected/);
  assert.equal(completedContributionCount(await verifiedFanReceipts(f.connection, f.program, f.rider), f.fan.toBase58()), 0);
});

test('insufficient SOL is caught before wallet approval', async () => {
  const f = await paymentFixture();
  f.connection.getBalance = async () => 0;
  await assert.rejects(contributeDirect(f.ctx, f.rider, 1234432n, f.expense), /Insufficient Devnet SOL/);
  assert.deepEqual(f.stages, []);
});
