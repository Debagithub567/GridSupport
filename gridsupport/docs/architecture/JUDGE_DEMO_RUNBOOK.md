# GridSupport payment demonstration

## Devnet prerequisite

See [mock-token setup](MOCK_USDC_SETUP.md) for verified infrastructure, approval requirements and prepared commands. The approved in-place upgrade and issuer funding are now confirmed: the fan starts with 100 gsUSDC and the rider with 0. The real 2 gsUSDC Phantom payment has now passed independent verification: the fan has 98 gsUSDC and rider has 2, with an immutable expense receipt and unchanged €320/€500 coverage. See the setup document for the exact signature and receipt; the operator also confirmed that 98 gsUSDC, VERIFIED SUPPORTER — 1 contribution, and €320/€500 persist after reloading. Preserve the existing rider, season, expenses and sponsorships.

Run the app with the ignored server-only Devnet RPC configuration:

```sh
cd frontend
npm run dev -- --host 127.0.0.1 --port 5173 --strictPort
```

## Manual Phantom acceptance

1. Record the exact fan public address (different from rider `DAoW97hEsPNHYB8rP7FpwgiNUiMwMH5nrvqtJdPyY84V`). Connect that wallet in Phantom on Devnet. The operator issuer must previously fund its canonical ATA, normally to 100 gsUSDC. Never enter a seed phrase in the app.
2. Open `/fan`, select the existing registered rider and one individual verified expense. Record actual fan and rider balances and expense EUR in-kind coverage.
3. Enter `2` gsUSDC and click **SUPPORT RIDER**. Approve the transaction in Phantom. The fan pays receipt rent and any missing rider ATA rent. The application displays success only after confirmed signature-bound debit/credit and matching persistent receipt verification.
4. Copy the real signature and receipt PDA from the transaction/receipt account. Verify fan balance decreases by exactly 2 and rider balance increases by exactly 2. If starting at 100, the fan ends at 98. Exactly one receipt must identify the fan, rider, expense, mint and amount.
5. Reload `/fan`, reselect the rider if needed, and reconnect the same fan wallet. Verified supporter recognition must persist. Open `/racer` with the rider wallet and confirm the payment is listed. EUR committed coverage must remain unchanged.
6. Reject a separate wallet approval: no receipt, payment or new recognition may appear. Try zero and more gsUSDC than available: no successful payment. Insufficient SOL must be identified separately. Wrong mint, unauthorized source, cross-rider expense and duplicate receipt are covered by the contract integration suite.
7. If confirmation times out, inspect the displayed signature and receipt before retrying. The browser persists unresolved payment identity across refresh and checks historical status/receipt before permitting another payment. A recovered confirmed signature still requires matching transfer metadata and receipt before success. Never interpret a timeout as proof of failure.
8. Existing shop sponsorships still qualify for recognition only after rider delivery confirmation. Expense sharing, layout, media and the Community Effect presentation are unchanged.

The operator performed the real Phantom approval, and a separate read-only verifier checked the finalized Devnet transaction, exact debit/credit, receipt, persistent eligibility evidence and unchanged original account contents. The frontend success and badge were operator-observed, not browser-automated. Keep local-validator results distinct from the real Devnet proof.

## Automated checks

```sh
# Repository root: builds local-mint SBF, Rust + LiteSVM suites,
# restores default SBF, default-mint guard and IDL tests.
npm test
npm run typecheck
cargo test --offline
node --import tsx scripts/check-devnet-compatibility.mjs
cd frontend
npm test
npm run test:sharing
npm run build
```

For an isolated validator (not Devnet), use `scripts/start-local-fan-validator.sh` and the existing `frontend` `test:local-validator` command with its temporary local mint authority. Stop the validator to restore the default artifact. Phantom does not support the custom localhost network; temporary test-wallet results are not Phantom results. Do not reset the Devnet ledger or create a new rider merely to run this demonstration.
