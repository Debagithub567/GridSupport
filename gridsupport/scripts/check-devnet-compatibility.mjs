// Read-only RPC + isolated LiteSVM execution, never a Devnet transaction.
// Run with node --import tsx scripts/check-devnet-compatibility.mjs.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PublicKey} from '@solana/web3.js';
import {getAssociatedTokenAddressSync} from '@solana/spl-token';
import {Fixture, PROGRAM_ID, instruction, profilePda, seasonPda, success} from '../tests/integration/helpers.ts';
import {devnetConnection} from './inspect-devnet.mjs';

try {
  const connection = await devnetConnection();
  const mint = new PublicKey('Eu5ZdwKKpSNej1koShWYBm7SKoPE2utvtb3yLWSjRxf1');
  const rider = new PublicKey('DAoW97hEsPNHYB8rP7FpwgiNUiMwMH5nrvqtJdPyY84V');
  const existing = await connection.getProgramAccounts(PROGRAM_ID);
  const mintInfo = await connection.getAccountInfo(mint);
  const deployed = await connection.getAccountInfo(new PublicKey((await connection.getAccountInfo(PROGRAM_ID)).data.subarray(4, 36)));
  const local = await readFile(new URL('../target/deploy/gridsupport.so', import.meta.url));
  const results = [];
  for (const [name, binary] of [['deployed', deployed.data.subarray(45)], ['reviewed-local-default', local]]) {
    const f = new Fixture();
    f.svm.addProgram(PROGRAM_ID, binary);
    for (const {pubkey, account} of existing) f.svm.setAccount(pubkey, {...account, rentEpoch: 0});
    f.svm.setAccount(mint, {...mintInfo, rentEpoch: 0});
    // These balances exist ONLY in this isolated simulator.
    const source = getAssociatedTokenAddressSync(mint, f.fanA.publicKey), destination = getAssociatedTokenAddressSync(mint, rider);
    f.setToken(source, f.fanA.publicKey, mint, 100_000_000n);
    f.setToken(destination, rider, mint, 0n);
    const profile = profilePda(rider), season = seasonPda(profile);
    assert.equal(String(f.state('RiderProfile', profile).rider), rider.toBase58());
    assert.equal(String(f.state('Season', season).rider), rider.toBase58());
    const expense = existing.find(({account}) => account.data.length === 106 && account.data.subarray(8, 40).equals(season.toBuffer())).pubkey;
    const ix = instruction('contribute_direct', {fan: f.fanA.publicKey, rider_profile: profile, mock_usdc_mint: mint,
      fan_token_account: source, rider_token_account: destination, season, expense}, {amount: 2_000_000n, nonce: 42n});
    success(f.sendInstructions(f.fanA, [ix]));
    assert.equal(f.balance(source), 98_000_000n);
    assert.equal(f.balance(destination), 2_000_000n);
    for (const {pubkey, account} of existing) assert.deepEqual(f.accountData(pubkey), account.data, 'Existing application account changed');
    const hasReceipt = !!f.svm.getAccount(ix.keys[8].pubkey);
    if (name === 'reviewed-local-default') {
      assert.ok(hasReceipt, 'Default binary must create a receipt');
      const paid = f.state('Contribution', ix.keys[8].pubkey);
      assert.equal(paid.amount, 2_000_000n);
      assert.equal(String(paid.expense), expense.toBase58());
    }
    results.push({binary: name, transferVerifiedInSimulation: true, receiptCreatedInSimulation: hasReceipt,
      preservedExistingAccounts: existing.length, expense: expense.toBase58()});
  }
  console.log(JSON.stringify({networkWrites: 0, results}, null, 2));
} catch (error) {
  console.error('Check diagnostic:', String(error.message).replace(/https?:\/\/[^\s]+/g, '[redacted URL]'));
  console.error('Compatibility check failed; inspect local artifacts and read-only RPC access. Provider details redacted.');
  process.exitCode = 1;
}
