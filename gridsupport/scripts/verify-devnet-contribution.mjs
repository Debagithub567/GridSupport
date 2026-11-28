// Read-only verification of the real Phantom payment, including refresh evidence.
// node --import tsx scripts/verify-devnet-contribution.mjs <SIGNATURE>
import assert from 'node:assert/strict';
import {readFile, writeFile} from 'node:fs/promises';
import {PublicKey} from '@solana/web3.js';
import {getAssociatedTokenAddressSync, getAccount} from '@solana/spl-token';
import {createGridProgram} from '../frontend/src/chain/program.ts';
import {devnetConnection} from './inspect-devnet.mjs';

try {
  const signature = process.argv[2];
  assert.match(signature || '', /^[1-9A-HJ-NP-Za-km-z]{64,90}$/);
  const connection = await devnetConnection();
  const program = createGridProgram(connection);
  const fan = new PublicKey('HEDAri8JV8DXDU2eN7EnJ9ELkXJ5GLBGiFemnQwx8vQA');
  const rider = new PublicKey('DAoW97hEsPNHYB8rP7FpwgiNUiMwMH5nrvqtJdPyY84V');
  const mint = new PublicKey('Eu5ZdwKKpSNej1koShWYBm7SKoPE2utvtb3yLWSjRxf1');
  const source = getAssociatedTokenAddressSync(mint, fan), recipient = getAssociatedTokenAddressSync(mint, rider);
  const tx = await connection.getTransaction(signature, {commitment: 'confirmed', maxSupportedTransactionVersion: 0});
  assert.ok(tx?.meta && !tx.meta.err, 'Transaction must be confirmed and successful');
  const message = tx.transaction.message;
  assert.ok('accountKeys' in message, 'Expected the frontend legacy transaction');
  const keys = message.accountKeys;
  const payments = message.instructions.filter(ix => keys[ix.programIdIndex]?.equals(program.programId))
    .map(ix => ({ix, decoded: program.coder.instruction.decode(ix.data, 'base58')}))
    .filter(item => item.decoded?.name === 'contributeDirect');
  assert.equal(payments.length, 1);
  const {ix, decoded} = payments[0];
  assert.ok(keys[ix.accounts[0]].equals(fan) && ix.accounts[0] < message.header.numRequiredSignatures);
  assert.equal(decoded.data.amount.toString(), '2000000');
  const address = keys[ix.accounts[8]];
  const info = await connection.getAccountInfo(address, 'confirmed');
  assert.ok(info?.owner.equals(program.programId));
  const receipt = program.coder.accounts.decode('contribution', info.data);
  const nonce = Buffer.alloc(8); nonce.writeBigUInt64LE(BigInt(receipt.nonce.toString()));
  const [expected, bump] = PublicKey.findProgramAddressSync([Buffer.from('contribution'), fan.toBuffer(), nonce], program.programId);
  assert.ok(address.equals(expected)); assert.equal(receipt.bump, bump);
  for (const [field, value] of Object.entries({fan, rider, mint, source, recipient, expense: keys[ix.accounts[7]]}))
    assert.ok(receipt[field].equals(value), `Receipt ${field} mismatch`);
  assert.ok(!receipt.expense.equals(PublicKey.default), 'Payment must identify an expense');
  assert.equal(receipt.amount.toString(), '2000000'); assert.equal(receipt.decimals, 6);
  assert.equal(receipt.nonce.toString(), decoded.data.nonce.toString());
  const before = await readFile('/tmp/gridsupport-feature2/pre-upgrade-accounts.json', 'utf8').then(JSON.parse);
  for (const saved of before) {
    const current = await connection.getAccountInfo(new PublicKey(saved.address), 'confirmed');
    assert.equal(current?.data.toString('base64'), saved.data, `Existing account changed: ${saved.address}`);
  }
  const amount = (entries, key) => BigInt(entries.find(entry => entry.accountIndex === keys.findIndex(k => k.equals(key)) && entry.mint === mint.toBase58()).uiTokenAmount.amount);
  const fanBefore = amount(tx.meta.preTokenBalances, source), fanAfter = amount(tx.meta.postTokenBalances, source);
  const riderBefore = amount(tx.meta.preTokenBalances, recipient), riderAfter = amount(tx.meta.postTokenBalances, recipient);
  assert.equal(fanBefore - fanAfter, 2_000_000n); assert.equal(riderAfter - riderBefore, 2_000_000n);
  const records = await connection.getProgramAccounts(program.programId, {commitment: 'confirmed', filters: [
    {dataSize: program.coder.accounts.size('contribution')}, {memcmp: program.coder.accounts.memcmp('contribution')},
    {memcmp: {offset: 8, bytes: fan.toBase58()}},
  ]});
  assert.equal(records.filter(item => item.pubkey.equals(address)).length, 1);
  // The UI qualifies a fan only from a verified, positive persistent receipt.
  assert.ok(receipt.fan.equals(fan) && BigInt(receipt.amount.toString()) > 0n);
  const reread = await connection.getAccountInfo(address, 'confirmed');
  assert.ok(reread?.data.equals(info.data), 'Receipt must be independently rediscoverable');
  const report = {network: 'devnet', signature, receipt: address.toBase58(), fan: fan.toBase58(), rider: rider.toBase58(),
    expense: receipt.expense.toBase58(), mint: mint.toBase58(), amountUnits: '2000000', decimals: 6,
    transactionBalances: {fanBefore: fanBefore.toString(), fanAfter: fanAfter.toString(), riderBefore: riderBefore.toString(), riderAfter: riderAfter.toString()},
    currentUnits: {fan: (await getAccount(connection, source)).amount.toString(), rider: (await getAccount(connection, recipient)).amount.toString()},
    originalAccountsUnchanged: before.length, receiptRediscovered: true, supporterReceiptEvidenceQualifies: true};
  await writeFile('/tmp/gridsupport-feature2/verified-payment.json', JSON.stringify(report, null, 2), {mode: 0o600});
  console.log(JSON.stringify(report, null, 2));
} catch (error) {
  console.error('Payment verification failed:', error instanceof assert.AssertionError ? error.message : 'Check signature and RPC access (provider details redacted).');
  process.exitCode = 1;
}
