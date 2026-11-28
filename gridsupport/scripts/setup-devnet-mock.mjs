// Operator-only setup of the pinned mint; no wallet generation or replacement mint.
import {readFile} from 'node:fs/promises';
import {Connection, Keypair, PublicKey, SystemProgram, Transaction, sendAndConfirmTransaction} from '@solana/web3.js';
import {TOKEN_PROGRAM_ID, getMint, getAccount, getAssociatedTokenAddressSync,
  createAssociatedTokenAccountIdempotentInstruction, createMintToCheckedInstruction} from '@solana/spl-token';
import {devnetConnection} from './inspect-devnet.mjs';

const usage = `Usage: node scripts/setup-devnet-mock.mjs --payer <operator.json>
  --mint-authority <authority.json> --fan <Phantom-public-address> --rider <registered-rider-public-address> [--execute]
Default: read-only Devnet inspection and exact plan. RPC comes from server-only
SOLANA_RPC_URL or frontend/.env.local. Never put credentials in CLI arguments.
Creates only missing ATAs, tops fan total tokens up to 100 gsUSDC and SOL to 0.02.
Does not create mints, wallets, rider profiles, or deploy programs. --execute requires prior operator approval.`;
const args = process.argv.slice(2);
if (args.includes('--help')) {console.log(usage); process.exit(0);}
const allowed = new Set(['--payer', '--mint-authority', '--fan', '--rider', '--execute']);
const options = {};
for (let i = 0; i < args.length; i++) {
  const arg = args[i];
  if (!allowed.has(arg) || options[arg]) throw new Error('Invalid or duplicate setup option. ' + usage);
  if (arg === '--execute') options[arg] = true;
  else {if (!args[i + 1] || args[i + 1].startsWith('--')) throw new Error(usage); options[arg] = args[++i];}
}
for (const name of ['--payer', '--mint-authority', '--fan', '--rider']) if (!options[name]) throw new Error(usage);
const load = async file => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(await readFile(file, 'utf8'))));
try {
  const [payer, authority] = await Promise.all([load(options['--payer']), load(options['--mint-authority'])]);
  const fan = new PublicKey(options['--fan']), rider = new PublicKey(options['--rider']);
  if (fan.equals(rider)) throw new Error('Fan, rider must use separate wallets.');
  const rust = await readFile(new URL('../programs/gridsupport/src/constants.rs', import.meta.url), 'utf8');
  const frontend = await readFile(new URL('../frontend/src/chain/fanTransactions.ts', import.meta.url), 'utf8');
  const pinned = rust.match(/Some\(pubkey!\("([^"]+)"\)\)/)?.[1];
  if (!pinned || !frontend.includes(`DEVNET_MOCK_USDC_MINT = new PublicKey('${pinned}')`)) throw new Error('Contract/frontend mint mismatch.');
  const mint = new PublicKey(pinned);
  if (mint.equals(new PublicKey(new Uint8Array(32).fill(77)))) throw new Error('Local test mint is forbidden.');
  const connection = await devnetConnection();
  const info = await getMint(connection, mint, 'confirmed', TOKEN_PROGRAM_ID);
  if (info.decimals !== 6 || !info.mintAuthority?.equals(authority.publicKey) || !info.isInitialized)
    throw new Error('Mint decimals, initialization or authority mismatch.');
  const idl = JSON.parse(await readFile(new URL('../frontend/src/chain/gridsupport.json', import.meta.url)));
  const programId = new PublicKey(idl.address);
  const [profile] = PublicKey.findProgramAddressSync([Buffer.from('rider'), rider.toBuffer()], programId);
  const account = await connection.getAccountInfo(profile);
  const discriminator = idl.accounts.find(item => /riderprofile/i.test(item.name)).discriminator;
  if (!account?.owner.equals(programId) || account.data.length !== 41 ||
    !account.data.subarray(0, 8).equals(Buffer.from(discriminator)) || !account.data.subarray(8, 40).equals(rider.toBuffer()))
    throw new Error('Rider must have an existing canonical registered profile.');
  const transaction = new Transaction();
  const atas = [];
  for (const owner of [fan, rider]) {
    const ata = getAssociatedTokenAddressSync(mint, owner);
    const existing = await connection.getAccountInfo(ata);
    if (existing) {
      const token = await getAccount(connection, ata, 'confirmed', TOKEN_PROGRAM_ID);
      if (!token.owner.equals(owner) || !token.mint.equals(mint) || token.isFrozen) throw new Error('Invalid or frozen ATA.');
    } else transaction.add(createAssociatedTokenAccountIdempotentInstruction(payer.publicKey, ata, owner, mint));
    atas.push({owner: owner.toBase58(), address: ata.toBase58(), create: !existing});
  }
  const sources = await connection.getTokenAccountsByOwner(fan, {mint});
  const total = sources.value.reduce((sum, item) => sum + item.account.data.readBigUInt64LE(64), 0n);
  const target = 100_000_000n, issuance = total < target ? target - total : 0n;
  if (issuance) transaction.add(createMintToCheckedInstruction(mint, new PublicKey(atas[0].address), authority.publicKey, issuance, 6));
  const fanSol = await connection.getBalance(fan), solTopUp = Math.max(0, 20_000_000 - fanSol);
  if (solTopUp) transaction.add(SystemProgram.transfer({fromPubkey: payer.publicKey, toPubkey: fan, lamports: solTopUp}));
  const rent = atas.filter(item => item.create).length * await connection.getMinimumBalanceForRentExemption(165);
  transaction.feePayer = payer.publicKey;
  transaction.recentBlockhash = (await connection.getLatestBlockhash()).blockhash;
  const fee = transaction.instructions.length ? (await connection.getFeeForMessage(transaction.compileMessage())).value : 0;
  if (fee === null) throw new Error('Unable to estimate transaction fee.');
  const cost = rent + solTopUp + fee;
  console.log(JSON.stringify({network: 'devnet', mode: options['--execute'] ? 'execute' : 'read-only', programId: programId.toBase58(),
    payer: payer.publicKey.toBase58(), mintAuthority: authority.publicKey.toBase58(), mint: pinned, tokenProgram: TOKEN_PROGRAM_ID.toBase58(),
    decimals: info.decimals, fan: fan.toBase58(), rider: rider.toBase58(), atas, fanUnitsBefore: total.toString(), mintUnits: issuance.toString(),
    fanLamportsBefore: fanSol, solTopUp, rentLamports: rent, feeLamports: fee, totalPayerLamports: cost}, null, 2));
  if (await connection.getBalance(payer.publicKey) < cost) throw new Error('Operator has insufficient Devnet SOL.');
  if (!options['--execute']) {console.log('No writes. Review this plan and obtain approval before adding --execute.'); process.exit(0);}
  if (!transaction.instructions.length) {console.log('Already funded; no transaction needed.'); process.exit(0);}
  const signers = payer.publicKey.equals(authority.publicKey) || !issuance ? [payer] : [payer, authority];
  console.log('Confirmed setup signature:', await sendAndConfirmTransaction(connection, transaction, signers, {commitment: 'confirmed'}));
  for (const ata of atas) console.log('Verified token balance:', ata.address, (await getAccount(connection, new PublicKey(ata.address))).amount.toString());
} catch (error) {
  // RPC errors can contain authenticated endpoints. Print only our own validation errors.
  const message = error instanceof Error ? error.message : '';
  console.error(/^(Fan,|Contract\/|Local test|Mint decimals|Rider must|Invalid or frozen|Unable to estimate|Operator has)/.test(message)
    ? message : 'Setup failed; check operator files, public addresses and RPC access (provider details redacted).');
  process.exitCode = 1;
}
