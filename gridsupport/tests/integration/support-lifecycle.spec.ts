import assert from 'node:assert/strict';
import {Keypair} from '@solana/web3.js';
import {Fixture, TEST_MINT, PROGRAM_ID, instruction, pda, profilePda, seasonPda, success, failure, assertEvent} from './helpers.js';

function setup() {
  const f = new Fixture();
  success(f.initialize()); success(f.createSeason(10000n));
  const expense = f.addExpense(10000n).address;
  const season = seasonPda(profilePda(f.rider.publicKey));
  const accounts = {fan: f.fanA.publicKey, rider_profile: profilePda(f.rider.publicKey),
    mock_usdc_mint: TEST_MINT, fan_token_account: f.ata(f.fanA.publicKey),
    rider_token_account: f.ata(f.rider.publicKey), season, expense};
  return {f, expense, season, accounts};
}

describe('completed support receipts', () => {
  it('attributes exact token payments, persists receipts, prevents replay and leaves EUR coverage unchanged', () => {
    const {f, expense, accounts} = setup();
    const ix = instruction('contribute_direct', accounts, {amount: 1234432n, nonce: 42n});
    const receipt = ix.keys[8].pubkey;
    const before = f.accountData(expense);
    success(f.sendInstructions(f.fanA, [ix]));
    const paid = f.state('Contribution', receipt);
    assert.equal(paid.amount, 1234432n); assert.equal(paid.decimals, 6);
    for (const [field, expected] of Object.entries({fan: f.fanA.publicKey, rider: f.rider.publicKey,
      expense, mint: TEST_MINT, source: accounts.fan_token_account, recipient: accounts.rider_token_account})) {
      assert.equal(String(paid[field]), expected.toBase58());
    }
    assert.deepEqual(f.accountData(expense), before);
    const balance = f.balance(accounts.fan_token_account);
    failure(f.sendInstructions(f.fanA, [ix]));
    assert.equal(f.balance(accounts.fan_token_account), balance);
    const next = instruction('contribute_direct', accounts, {amount: balance + 1n, nonce: 43n});
    failure(f.sendInstructions(f.fanA, [next]));
    assert.equal(f.svm.getAccount(next.keys[8].pubkey), null, 'failed CPI leaves no receipt');
  });

  it('rejects cross-rider expenses, missing relationship halves and substituted receipt addresses atomically', () => {
    const {f, accounts} = setup();
    success(f.initialize(f.secondRider)); success(f.createSeason(100n, f.secondRider));
    const other = f.addExpense(100n, f.secondRider).address;
    for (const overrides of ([{expense: other}, {season: seasonPda(profilePda(f.secondRider.publicKey))},
      {season: PROGRAM_ID},
      {contribution: Keypair.generate().publicKey}] as Record<string, import("@solana/web3.js").PublicKey>[])) {
      const ix = instruction('contribute_direct', {...accounts, ...overrides}, {amount: 1n});
      const before = f.balance(accounts.fan_token_account);
      failure(f.sendInstructions(f.fanA, [ix]));
      assert.equal(f.balance(accounts.fan_token_account), before);
      assert.equal(f.svm.getAccount(ix.keys[8].pubkey), null);
    }
  });

  it('rejects a source/destination alias instead of issuing a receipt for a self-transfer', () => {
    const {f, accounts} = setup();
    f.setToken(accounts.rider_token_account, f.rider.publicKey, TEST_MINT, 100n);
    const ix = instruction('contribute_direct', {...accounts, fan: f.rider.publicKey,
      fan_token_account: accounts.rider_token_account}, {amount: 1n});
    failure(f.sendInstructions(f.rider, [ix]), 'ConstraintDuplicateMutableAccount');
    assert.equal(f.balance(accounts.rider_token_account), 100n);
    assert.equal(f.svm.getAccount(ix.keys[8].pubkey), null);
  });

  it('rolls back the receipt and transfer when a later instruction fails', () => {
    const {f, expense, season, accounts} = setup();
    const ix = instruction('contribute_direct', accounts, {amount: 100n});
    const bad = instruction('sponsor_expense', {merchant: f.fanA.publicKey, season, expense,
      sponsorship: pda(Buffer.from('sponsorship'), expense.toBuffer(), Buffer.alloc(8))}, {amount_cents: 0n});
    const before = f.balance(accounts.fan_token_account);
    failure(f.sendInstructions(f.fanA, [ix, bad]), 'InvalidSponsorshipAmount');
    assert.equal(f.balance(accounts.fan_token_account), before);
    assert.equal(f.balance(accounts.rider_token_account), 0n);
    assert.equal(f.svm.getAccount(ix.keys[8].pubkey), null);
  });

  it('acknowledges only the owning rider’s in-kind delivery once, without changing coverage', () => {
    const {f, expense, season} = setup();
    const sponsorship = f.sponsor(expense, 200n).address;
    const delivery = pda(Buffer.from('delivery'), sponsorship.toBuffer());
    const accounts = {rider: f.rider.publicKey, rider_profile: profilePda(f.rider.publicKey),
      season, expense, sponsorship, delivery};
    const before = f.accountData(expense);
    failure(f.send('acknowledge_delivery', {...accounts, rider: f.fanA.publicKey}, {}, f.fanA));
    assert.equal(f.svm.getAccount(delivery), null);
    const meta = success(f.send('acknowledge_delivery', accounts, {}, f.rider));
    assert.equal(String(f.state('Delivery', delivery).sponsorship), sponsorship.toBase58());
    assertEvent(meta, 'DeliveryAcknowledged', {sponsorship, rider: f.rider.publicKey});
    failure(f.send('acknowledge_delivery', accounts, {}, f.rider));
    const wrong = f.addExpense(500n).address;
    failure(f.send('acknowledge_delivery', {...accounts, expense: wrong,
      delivery: Keypair.generate().publicKey}, {}, f.rider));
    assert.deepEqual(f.accountData(expense), before);
  });
});
