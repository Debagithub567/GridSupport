// Operator-only setup. Never import this module into the frontend.
import {chmod, mkdir, readFile, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {Connection, Keypair, PublicKey, clusterApiUrl} from '@solana/web3.js';
import {TOKEN_PROGRAM_ID, createMint, getMint, getOrCreateAssociatedTokenAccount, mintTo} from '@solana/spl-token';

const usage = `Usage: node scripts/setup-devnet-mock.mjs --directory <private-directory-outside-repo>
  --payer <operator-keypair.json> --mint-authority <authority-keypair.json> [--rpc <devnet-rpc>]
  [--create-mint] [--execute]
Without --execute this prints a plan and performs no writes or RPC calls.
Default: fund the configured devnet mock mint. --create-mint creates a replacement;
its public address must then be pinned in constants.rs and fanTransactions.ts and rebuilt.
Test fan and rider keypairs are saved outside the repository, mode 0600.
Funding uses the operator payer's devnet SOL; fan tokens are topped up to 100 gsUSDC.
The operator must already have devnet SOL and the mint authority. No mainnet support.`;
const args = process.argv.slice(2);
if (args.includes('--help')) {console.log(usage); process.exit(0);}
const allowed = new Set(['--directory', '--payer', '--mint-authority', '--rpc', '--create-mint', '--execute']);
for (let i = 0; i < args.length; i++) {
  if (!allowed.has(args[i])) throw new Error(`Unknown argument: ${args[i]}`);
  if (!['--create-mint', '--execute'].includes(args[i])) {
    if (!args[i + 1] || args[i + 1].startsWith('--')) throw new Error(`Missing value for ${args[i]}`);
    i++;
  }
}
const option = name => args[args.indexOf(name) + 1];
for (const required of ['--directory', '--payer', '--mint-authority']) if (!args.includes(required)) throw new Error(usage);
const root = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const directory = path.resolve(option('--directory'));
if (directory === path.dirname(root) || directory.startsWith(path.dirname(root) + path.sep))
  throw new Error('Keep generated wallet secrets outside the Git repository.');
const rust = await readFile(new URL('../programs/gridsupport/src/constants.rs', import.meta.url), 'utf8');
const frontend = await readFile(new URL('../frontend/src/chain/fanTransactions.ts', import.meta.url), 'utf8');
const pinned = rust.match(/Some\(pubkey!\("([^"]+)"\)\)/)?.[1];
if (!pinned || !frontend.includes(`DEVNET_MOCK_USDC_MINT = new PublicKey('${pinned}')`)) throw new Error('Contract and frontend mint pins disagree.');
console.log(`${args.includes('--create-mint') ? 'Create replacement' : 'Use configured'} devnet mint${args.includes('--create-mint') ? '' : ': ' + pinned}; fund temporary fan/rider wallets in ${directory}.`);
if (!args.includes('--execute')) {console.log('Dry run. Add --execute only when broadcasting is authorized.'); process.exit(0);}
const connection = new Connection(args.includes('--rpc') ? option('--rpc') : clusterApiUrl('devnet'), 'confirmed');
if (await connection.getGenesisHash() !== 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG') throw new Error('RPC is not Solana devnet.');
const load = async file => Keypair.fromSecretKey(Uint8Array.from(JSON.parse(await readFile(file, 'utf8'))));
const payer = await load(option('--payer'));
const authority = await load(option('--mint-authority'));
await mkdir(directory, {recursive: true, mode: 0o700});
await chmod(directory, 0o700);
const wallet = async name => {
  const file = path.join(directory, `${name}.json`);
  try {return await load(file);} catch (error) {
    if (error.code !== 'ENOENT') throw error;
    const signer = Keypair.generate();
    await writeFile(file, JSON.stringify(Array.from(signer.secretKey)), {mode: 0o600, flag: 'wx'});
    return signer;
  }
};
let mint = new PublicKey(pinned);
if (args.includes('--create-mint')) {
  const mintKey = await wallet('mock-mint');
  mint = mintKey.publicKey;
  if (!await connection.getAccountInfo(mint, 'confirmed')) await createMint(connection, payer, authority.publicKey, null, 6, mintKey, {commitment: 'confirmed'}, TOKEN_PROGRAM_ID);
}
const info = await getMint(connection, mint, 'confirmed', TOKEN_PROGRAM_ID);
if (info.decimals !== 6 || !info.mintAuthority?.equals(authority.publicKey)) throw new Error('Mint decimals or operator authority do not match.');
const fan = await wallet('fan');
const rider = await wallet('rider');
// Top up transaction fees using the explicit operator payer, never its secret in browser code.
const {SystemProgram, Transaction, sendAndConfirmTransaction} = await import('@solana/web3.js');
for (const signer of [fan, rider]) {
  const balance = await connection.getBalance(signer.publicKey, 'confirmed');
  if (balance < 100_000_000) await sendAndConfirmTransaction(connection, new Transaction().add(
    SystemProgram.transfer({fromPubkey: payer.publicKey, toPubkey: signer.publicKey, lamports: 100_000_000 - balance})), [payer], {commitment: 'confirmed'});
}
const source = await getOrCreateAssociatedTokenAccount(connection, payer, mint, fan.publicKey, false, 'confirmed');
const recipient = await getOrCreateAssociatedTokenAccount(connection, payer, mint, rider.publicKey, false, 'confirmed');
const target = 100n * 10n ** BigInt(info.decimals);
if (source.amount < target) await mintTo(connection, payer, mint, source.address, authority, target - source.amount, [], {commitment: 'confirmed'});
const manifest = {network: 'devnet', mint: mint.toBase58(), decimals: info.decimals, fan: fan.publicKey.toBase58(),
  rider: rider.publicKey.toBase58(), fanTokenAccount: source.address.toBase58(), riderTokenAccount: recipient.address.toBase58()};
await writeFile(path.join(directory, 'public-manifest.json'), JSON.stringify(manifest, null, 2), {mode: 0o600});
console.log(JSON.stringify(manifest, null, 2));
if (args.includes('--create-mint')) console.log('Pin this public mint in both contract and frontend before building. No program deployment was performed.');
