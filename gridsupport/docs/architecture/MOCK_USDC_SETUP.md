# GridSupport Devnet gsUSDC setup

## Deployment and funding — confirmed 28 November 2026

The user approved the consolidated 1.63 SOL peak reserve checkpoint and confirmed that the fan may also be the existing mint/upgrade authority for this Devnet demo.

- Fan: `HEDAri8JV8DXDU2eN7EnJ9ELkXJ5GLBGiFemnQwx8vQA`.
- In-place upgrade signature: `Ks7wgwQBPJz8ekwdx7rhk3D4YoBnNbFAeEtQ7hMVscAEwSXvgpxb5MpADoLXHd6BffKD1RMou87PRajngPttzys`.
- Deployment slot: `527241049`; deployed binary matches the reviewed SHA-256 below. Program ID and upgrade authority are unchanged. All 18 original application accounts retain identical data, owners and lamports.
- Temporary buffer `8YYehPnSKpB4G8u4MsTsD6zXi7zHEqbaFUd1WSQBM4wH` closed after success, returning its rent. The first upload hit an RPC retry limit; resuming the same buffer succeeded without duplicate buffer funding. Net upgrade debit: **0.208922200 SOL** (0.207467200 additional program rent plus 0.001455000 transaction fees).
- Atomic ATA creation/funding signature: `5n9xyvytEd9yaaWgXpqsb9bDrLKJHG2DC6R8SYugM396qdTF1hDpECfh8wsfHCTEFiaRi3NBDATQXrCsqupQMbdg`.
- Fan ATA `32uV6q5Hm8emusYG5cJeYaZbQm2pd9FfYAw34XY5RUmm`: **100 gsUSDC**; rider ATA `J9MUYvL94ADBxXLdATN4zQr7keR1eGDCXHGAF2GbxMZH`: **0 gsUSDC**, verified immediately after setup. Only the existing mint was used; no SOL top-up was needed.
- Setup debit: **0.002981880 SOL**, including 0.000005000 fee. Total net infrastructure debit: **0.211904080 SOL**, within the approved cap.

## Real Phantom payment — independently verified 28 November 2026

- Finalized payment signature: [`2mL44b1XLVxb7mecMVfdioEwLXLP5J18THukTWUaox5Ve5UrVUb2XbGnBwPt6sVsJFAtE7oPTr3Ck4ZMT2o48W8W`](https://explorer.solana.com/tx/2mL44b1XLVxb7mecMVfdioEwLXLP5J18THukTWUaox5Ve5UrVUb2XbGnBwPt6sVsJFAtE7oPTr3Ck4ZMT2o48W8W?cluster=devnet), slot `527242165`.
- Persistent receipt: `8v9T7SnLaV4MBrzE4xPbREez6wihDzcJwiL8iSTkEWJ5`.
- Expense: `EAbSQRDqaofxs9FtM2ZpG6ytMYVRFeuhqCumeCA8jia5`.
- Six-decimal amount: **2,000,000 base units = 2 gsUSDC**; transaction-bound metadata proves fan **100 → 98**, rider **0 → 2**. Independent current account reads also report 98 and 2.
- The instruction's fan signer, mint, amount, nonce, canonical receipt PDA/bump, expense attribution, source and recipient all match the immutable on-chain receipt. Exactly one receipt was discovered for this fan. Independent enumeration and a second account read rediscover it without browser storage.
- All 18 original application account contents match the saved pre-upgrade snapshot. Token support did not alter EUR in-kind coverage; the selected expense remains **€320 / €500**.
- The receipt meets the existing positive, verified contribution criterion for supporter recognition. The operator reports the frontend displayed “Payment received: 2 gsUSDC”, “Transfer and receipt verified”, 98 gsUSDC and “VERIFIED SUPPORTER — 1 completed token contribution”. No badge implementation was duplicated or expanded.
- Browser refresh verification **passed**, explicitly confirmed by the operator on 28 November 2026: **98 gsUSDC**, **VERIFIED SUPPORTER — 1 contribution**, and **€320/€500 expense coverage** all persist after reloading. Persistent blockchain receipt and eligibility were also independently re-read successfully.

Reverify without signing or sending any transaction:

```sh
node --import tsx scripts/verify-devnet-contribution.mjs 2mL44b1XLVxb7mecMVfdioEwLXLP5J18THukTWUaox5Ve5UrVUb2XbGnBwPt6sVsJFAtE7oPTr3Ck4ZMT2o48W8W
```

The full original-account comparison requires the operator's private temporary snapshot `/tmp/gridsupport-feature2/pre-upgrade-accounts.json`, intentionally excluded from Git. Public signature, receipt, token and eligibility evidence is recorded above. Do not rerun funding after the payment: 98 gsUSDC is the correct ending balance, not a funding shortfall to refill.

## Original read-only state — 28 November 2026

- Network genesis: `EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG` (Devnet).
- Executable program: `H98fSKptEE9rVR11K75GY5xdUkDk8bEGYsyjuosX9wVQ`.
- ProgramData: `J7XPkwmLtAwJFvyYVHRrBwCTboG9HDPwCDJF5UfjiGe7`; deployment slot `512308150`.
- Upgrade authority and mint authority: `HEDAri8JV8DXDU2eN7EnJ9ELkXJ5GLBGiFemnQwx8vQA`, matching the existing local CLI signer. Balance observed: 5.789334859 Devnet SOL.
- Existing dedicated mint: `Eu5ZdwKKpSNej1koShWYBm7SKoPE2utvtb3yLWSjRxf1`, six decimals, initialized, standard SPL Token (`TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA`), no freeze authority, **zero total supply**.
- Registered rider: `DAoW97hEsPNHYB8rP7FpwgiNUiMwMH5nrvqtJdPyY84V`, 10.822724279 Devnet SOL, no gsUSDC account. Canonical ATA: `J9MUYvL94ADBxXLdATN4zQr7keR1eGDCXHGAF2GbxMZH`.
- At initial inspection, the fan address was not yet supplied; it was subsequently confirmed as the authority wallet above.
- Existing application accounts: 1 RiderProfile, 1 Season, 4 Expenses, 12 Sponsorships. Current fixed-width layouts match; no migration required by this change.

The original message means no source token account was found for the connected wallet and pinned mint. Independently, zero mint supply proves no fan can currently hold this token. Funding alone was insufficient: the previously deployed binary transferred tokens but created no persistent contribution receipt. This was verified using the downloaded binary in isolated LiteSVM, not by sending a Devnet transaction.

The reviewed local default binary creates the expense-specific receipt and preserves all 18 existing application accounts byte-for-byte in the same snapshot simulation. Its SHA-256 is `adb4ab1ab778ea2839f383310d8e9eb0ff488a2439364a26babed057360f4d6d` (275656 bytes). Existing source, IDL and frontend types already contain the receipt implementation; no contract rewrite or account migration was needed.

## Approval gate and commands

Before the explicit approval above, no mint issuance, ATA creation or upgrade was broadcast. The following documents the reviewed operation plan; future infrastructure changes still require explicit operator approval.

Read-only commands and the setup dry run are in [scripts/README.md](../../scripts/README.md). First obtain the fan's public address, distinct from the rider. Then run the dry run and present one exact checkpoint for:

1. In-place upgrade of the existing program, signed by the existing CLI authority; never a new program ID. The pre-upgrade capacity was 234816 bytes, requiring an automatic ProgramData extension. Reviewed estimate: 1.401170680 SOL temporary buffer rent (normally reclaimed by a successful upgrade), 0.207467200 SOL additional program rent, and a conservative 0.01 SOL transaction-fee allowance. Reserve about 1.619 SOL peak; recheck estimates immediately before approval/execution. CLI retries/priority pricing can change actual fees.
2. Missing fan/rider ATAs, top-up to 100 gsUSDC using the existing authorized issuer, and fan SOL shortfall to 0.02 SOL. Observed ATA rent is 0.001488440 SOL each. With both absent, rent plus a single-signature setup fee is 0.002981880 SOL, plus any fan SOL shortfall. The dry run computes actual fees if issuer and payer differ.

Build and test before upgrade (the full test command restores the default build):

```sh
npm test
npm run typecheck
cargo test --offline
```

Prepared upgrade command — **requires explicit approval before execution**:

```sh
solana program deploy --url devnet --use-rpc \
  --keypair ~/.config/solana/id.json \
  --fee-payer ~/.config/solana/id.json \
  --upgrade-authority ~/.config/solana/id.json \
  --program-id H98fSKptEE9rVR11K75GY5xdUkDk8bEGYsyjuosX9wVQ \
  target/deploy/gridsupport.so
```

This command uses the public Devnet endpoint, not a credential in command arguments. To reuse the authenticated server-only RPC, use a private CLI configuration file or a local relay; never paste authenticated URLs into shell history. Recheck genesis and authorities immediately before broadcasting. Review the artifact hash and all command arguments. Do not add `--final` or use a build with `local-test-mint`. After an approved upgrade, re-run inspection and compare the deployed code prefix against the reviewed artifact, allowing loader padding. Preserve snapshots of existing accounts and verify them again.

After funding approval, add `--execute` to the reviewed setup command. It creates only missing ATAs, issues only the fan's current shortfall, checks mint authority before any write and uses one atomic transaction. It never creates a replacement mint or new wallets. The authorized issuer is an operator role, not a public fan faucet.

## Local-only mint

`local-test-mint` pins `6Ckm2BrnXxsSjyG5b17kQQRjoECVrts92RKXVGT8XeqS` exclusively for isolated tests. Never deploy that artifact. `npm test` restores the default Devnet pin and verifies the local mint is rejected. No mainnet or real USDC is used.

## Browser operation and acceptance

The ignored `frontend/.env.local` now uses `SOLANA_RPC_URL` (server-only), not `VITE_SOLANA_RPC_URL`. The latter is rejected by Vite because VITE variables enter public bundles. HTTP and WebSocket use the same-origin `/solana-rpc` relay. Local dev and preview supply it; static hosting must supply its own protected relay. Do not publish the private endpoint.

```sh
cd frontend
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
# Production verification / preview:
npm run build
npm exec vite preview -- --host 127.0.0.1 --port 5174 --strictPort
```

The actual approved Devnet results are recorded above. Follow [the judge runbook](JUDGE_DEMO_RUNBOOK.md) for future demonstrations; do not accidentally repeat the completed payment or refill the fan merely to reproduce the starting balance.

Release commit boundaries: server-only RPC configuration; explicit-wallet operator setup; fan validation/recovery and focused regressions; read-only deployment/payment verification tools; actual Devnet results and runbooks. Existing contract, receipt-based badge and shop functionality is not recommitted as new implementation.

## Implementation changes and validation

Existing contract transfer checks, contribution PDA/schema, atomic receipts, canonical account readers, IDL/types, expense sharing and receipt-based supporter eligibility were reused without modification. No shop eligibility rule or UI styling/media changed.

| File | Purpose |
| --- | --- |
| `scripts/setup-devnet-mock.mjs` | Explicit public fan/existing rider setup, live dry run, checked authority, shortfall-only issuance, missing ATA creation and SOL budget. |
| `scripts/inspect-devnet.mjs` | Credential-redacted, read-only network/mint/program/authority/balance/rent inventory and artifact comparison. |
| `scripts/verify-devnet-contribution.mjs` | Read-only signature-bound proof of the real Phantom payment, receipt, exact token deltas, unchanged original accounts and supporter evidence. |
| `scripts/check-devnet-compatibility.mjs` | Execute downloaded/current binaries against existing account snapshots only in LiteSVM; compare receipts and unchanged account bytes. |
| `frontend/src/chain/fanTransactions.ts` | Funding/network/role/SOL errors, confirmation recovery and persisted unresolved-payment retry protection. |
| `frontend/src/FanSupport.tsx` | Preserve token-specific funding errors and show issuer setup guidance without redesign. |
| `frontend/src/chain/config.ts` | Browser uses same-origin Devnet relay, not authenticated VITE URL. |
| `frontend/vite.config.ts` | Server-only HTTP/WebSocket upstream and rejection of browser-visible RPC configuration. |
| `frontend/src/WalletControls.tsx` | Same-origin WebSocket endpoint matching the private RPC relay. |
| `frontend/.env.example` | Document server-only configuration. |
| `frontend/.env.local` (ignored) | Move existing private URL from `VITE_SOLANA_RPC_URL` to `SOLANA_RPC_URL`; value never printed. |
| `frontend/tests/completed-support.test.mjs` | Timeout recovery, persisted retry guard, failed/rejected recognition and SOL precheck regression coverage. |
| `frontend/tests/fan-transactions.test.mjs` | Token/SOL/rejection error distinction and rejection of rider-as-fan. |
| `frontend/tests/impact-ui.test.mjs` | Update existing UI stub for fan-specific error formatter. |
| `frontend/tests/local-validator.test.mjs` | Update obsolete funding-message expectation and existing Shop adapter progress expectation; no Shop implementation change. |
| `scripts/README.md` | Current operator command reference. |
| `docs/architecture/MOCK_USDC_SETUP.md` | Verified infrastructure, release gate, implementation report and commands. |
| `docs/architecture/JUDGE_DEMO_RUNBOOK.md` | Replace obsolete fan-as-in-kind instructions with real token/receipt/recognition acceptance flow. |

Verified commands: root `npm test` passed 14 Rust tests with local-mint feature, 29 TypeScript LiteSVM cases, 1 restored-default-mint guard and 3 IDL regressions. Root `cargo test --offline` passed 8 default-feature Rust tests (six contribution tests are feature-gated and ran in the first command). Root `npm run typecheck` passed. Frontend `npm test` passed 11 model/UI/hook tests plus 36 chain/lifecycle/sharing cases. `npm run test:sharing` passed 4 cases. Frontend `npm run build` passed TypeScript and production bundling; existing large-chunk warning remains. Credential-safe HTTP genesis and WebSocket subscription checks passed; browser module and production JS scans exclude the configured private RPC URL. Read-only snapshot compatibility check passed for all 18 existing accounts. The real Phantom payment subsequently passed independent Devnet verification as recorded above.

Initial local-validator diagnostics caught two obsolete test expectations (old funding wording and the Shop adapter's progress callback, whose final confirmed stage belongs to the caller hook). They were corrected without changing Shop behavior. Final isolated local-validator run passed all 7 cases, including signed fan transfer/receipt verification and the complete budget/shop/fan walkthrough. It used `node --import tsx --test --test-force-exit --test-timeout=60000 tests/local-validator.test.mjs` with `GRIDSUPPORT_LOCAL_RPC=http://127.0.0.1:8899` and the temporary local mint authority. Headless sharing-browser automation was not run because Chrome/Chromium was unavailable at the standard application paths; the four automated sharing regressions passed.
