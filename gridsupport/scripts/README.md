# Scripts

The four sponsorship instructions and the fan contribution are exercised by LiteSVM tests. `docs/architecture/MOCK_USDC_SETUP.md` contains the prepared Devnet CLI workflow; no Devnet mint creation, wallet funding, deployment, or transaction seeding command has been executed. The local program keypair is generated at `target/deploy/gridsupport-keypair.json` and is ignored by Git; a new checkout must generate or supply a matching keypair before `anchor build` checks program IDs.

On the inspected machine, the working SBF build command is `anchor build --arch v0 --tools-version v1.54`. The default tools version v1.57 is incomplete in its local cache. `npm test` builds the local-mint SBF binary, runs the TypeScript Mocha + LiteSVM integration suite, restores the default SBF binary, verifies that the restored binary rejects the local mint, then runs the existing IDL regression tests. The restore step also runs when the integration suite exits with a failure. `npm run typecheck` checks all TypeScript tests without emitting files. For the existing Rust token tests, build with `anchor build --arch v0 --tools-version v1.54 -- --features local-test-mint` and run `cargo test --offline --features local-test-mint`, then rebuild without the feature before any reviewed deployment.

`start-local-fan-validator.sh <temporary-directory>` builds the approved local-test-mint SBF, writes a real six-decimal standard SPL mint fixture and random mint authority with `prepare-local-fan-fixture.mjs`, and loads the mint and program into a fresh isolated validator. Stop it with Ctrl-C to restore the default SBF. With the validator running, `GRIDSUPPORT_LOCAL_RPC=http://127.0.0.1:8899 GRIDSUPPORT_LOCAL_MINT_AUTHORITY=<temporary-directory>/mint-authority.json npm run test:local-validator` from `frontend/` executes Rider, Shop and Fan RPC workflows. See [the Step 5 local guide](../docs/architecture/STAGE4B_STEP5_LOCAL_GUIDE.md).


## Devnet mock-token setup (operator only)

`node scripts/setup-devnet-mock.mjs --help` describes the setup script. It defaults to a dry run. Do not use `--execute` until devnet broadcasting is authorized.

Example dry run, using operator-owned files outside Git:

```sh
node scripts/setup-devnet-mock.mjs --directory /tmp/gridsupport-devnet-wallets --payer /path/to/operator.json --mint-authority /path/to/mint-authority.json
```

With explicit authorization, adding `--execute` validates the RPC genesis as devnet, checks the single configured standard SPL mint and its six decimals/authority, creates test wallets outside the Git root (private directory, mode 0600 key files), tops their SOL up from the specified payer, creates canonical token accounts and tops the fan up to 100 gsUSDC. Reruns reuse saved wallets and top up only the difference. It never deploys GridSupport. The rider must subsequently register through the ordinary Rider flow.

`--create-mint` creates a replacement mint using the supplied authority and persists its mint keypair outside Git. Pin its public address in both `programs/gridsupport/src/constants.rs` and `frontend/src/chain/fanTransactions.ts`, rebuild and test before any separately authorized deployment. Existing-mint mode needs that mint's actual authority; the script cannot obtain it. No mint authority or wallet secret belongs in frontend environment variables or bundles.

The local integration runner now executes the Rust tests against the same local-mint SBF artifact before TypeScript LiteSVM tests, and restores the default devnet-mint build on exit.
