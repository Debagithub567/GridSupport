# Scripts

Rider, sponsorship, direct token contribution and delivery instructions are exercised by LiteSVM tests. See `docs/architecture/MOCK_USDC_SETUP.md` for the current read-only Devnet findings and operator workflow. The local program keypair is generated at `target/deploy/gridsupport-keypair.json` and is ignored by Git; a new checkout must generate or supply a matching keypair before `anchor build` checks program IDs.

On the inspected machine, the working SBF build command is `anchor build --arch v0 --tools-version v1.54`. The default tools version v1.57 is incomplete in its local cache. `npm test` builds the local-mint SBF binary, runs the TypeScript Mocha + LiteSVM integration suite, restores the default SBF binary, verifies that the restored binary rejects the local mint, then runs the existing IDL regression tests. The restore step also runs when the integration suite exits with a failure. `npm run typecheck` checks all TypeScript tests without emitting files. For the existing Rust token tests, build with `anchor build --arch v0 --tools-version v1.54 -- --features local-test-mint` and run `cargo test --offline --features local-test-mint`, then rebuild without the feature before any reviewed deployment.

`start-local-fan-validator.sh <temporary-directory>` builds the approved local-test-mint SBF, writes a real six-decimal standard SPL mint fixture and random mint authority with `prepare-local-fan-fixture.mjs`, and loads the mint and program into a fresh isolated validator. Stop it with Ctrl-C to restore the default SBF. With the validator running, `GRIDSUPPORT_LOCAL_RPC=http://127.0.0.1:8899 GRIDSUPPORT_LOCAL_MINT_AUTHORITY=<temporary-directory>/mint-authority.json npm run test:local-validator` from `frontend/` executes Rider, Shop and Fan RPC workflows. See [the Step 5 local guide](../docs/architecture/STAGE4B_STEP5_LOCAL_GUIDE.md).


## Devnet mock-token setup (operator only)

The existing dedicated mint is pinned in Rust and frontend code. Do not create another mint or deploy a local-test build.

Read-only inspection uses server-only `SOLANA_RPC_URL`, falling back to the ignored `frontend/.env.local` file. It never prints the endpoint. The CLI wallet is read only to obtain its public address. An optional fan public address can be supplied:

```sh
node scripts/inspect-devnet.mjs <FAN_PUBLIC_ADDRESS>
node --import tsx scripts/check-devnet-compatibility.mjs
```

The compatibility check downloads current application accounts and executes both the deployed binary and reviewed default artifact in **isolated LiteSVM only**. It verifies transfers, receipt creation and byte-for-byte preservation of existing application accounts. It is not a real Devnet payment.

Setup dry run (replace only the public fan address; keypair paths identify existing operator-owned files):

```sh
node scripts/setup-devnet-mock.mjs \
  --payer ~/.config/solana/id.json \
  --mint-authority ~/.config/solana/id.json \
  --fan <FAN_PUBLIC_ADDRESS> \
  --rider DAoW97hEsPNHYB8rP7FpwgiNUiMwMH5nrvqtJdPyY84V
```

Without `--execute`, this validates Devnet, source pins, six-decimal standard SPL mint, authority, registered rider, accounts, balances and live costs, and prints the exact plan. It performs no writes. With **separate explicit approval**, add `--execute` to create only missing canonical ATAs and top up the fan's aggregate balance to 100 gsUSDC and SOL to 0.02. It never generates wallets, replaces the mint, registers a rider or deploys a program. Sequential reruns top up only the current shortfall; do not run multiple issuers concurrently or rerun after spending unless another top-up is intended. Normal fan UI never issues tokens.

The local integration runner executes Rust tests against the local-mint SBF, then TypeScript LiteSVM tests, and restores the default Devnet-mint artifact on exit.

After the real Phantom 2 gsUSDC payment, independently verify its signature without signing another transaction:

```sh
node --import tsx scripts/verify-devnet-contribution.mjs <PAYMENT_SIGNATURE>
```

This release-time verifier checks the confirmed transaction instruction and token deltas, canonical matching receipt, persistent rediscovery, supporter receipt evidence, and unchanged original accounts against the private `/tmp/gridsupport-feature2/pre-upgrade-accounts.json` snapshot. That temporary snapshot is intentionally not committed. The operator completed the manual Phantom UI refresh check for this milestone: 98 gsUSDC, VERIFIED SUPPORTER — 1 contribution, and €320/€500 coverage persisted after reloading. Future demonstrations should repeat that manual check.
