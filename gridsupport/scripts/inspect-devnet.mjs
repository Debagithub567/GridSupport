// Read-only inspection. Never logs RPC URLs or key material.
import {readFile, writeFile} from 'node:fs/promises';
import {Connection, Keypair, PublicKey} from '@solana/web3.js';
import {getMint, getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID} from '@solana/spl-token';
import {createHash} from 'node:crypto';

export async function devnetConnection() {
  let env = '';
  try { env = await readFile(new URL('../frontend/.env.local', import.meta.url), 'utf8'); } catch {}
  const setting = name => env.match(new RegExp(`^${name}=(.*)$`, 'm'))?.[1]?.trim().replace(/^['"]|['"]$/g, '');
  const rpc = process.env.SOLANA_RPC_URL || setting('SOLANA_RPC_URL') || setting('VITE_SOLANA_RPC_URL');
  const connection = new Connection(rpc || 'https://api.devnet.solana.com', 'confirmed');
  if (await connection.getGenesisHash() !== 'EtWTRABZaYq6iMfeYKouRu166VU2xqa1wcaWoxPkrZBG') throw new Error('Not Solana Devnet.');
  return connection;
}

if (process.argv[1]?.endsWith('/inspect-devnet.mjs') || process.argv[1] === 'scripts/inspect-devnet.mjs') {
  try {
    const connection = await devnetConnection();
    const idl = JSON.parse(await readFile(new URL('../frontend/src/chain/gridsupport.json', import.meta.url)));
    const mintAddress = new PublicKey('Eu5ZdwKKpSNej1koShWYBm7SKoPE2utvtb3yLWSjRxf1');
    const programId = new PublicKey(idl.address);
    const program = await connection.getAccountInfo(programId);
    console.log('network: devnet; program:', programId.toBase58(), {executable: program?.executable, owner: program?.owner.toBase58()});
    if (!program?.executable || program.data.readUInt32LE(0) !== 2) throw new Error('Expected an upgradeable deployed program.');
    const programData = new PublicKey(program.data.subarray(4, 36));
    const deployed = await connection.getAccountInfo(programData);
    const authority = deployed.data[12] ? new PublicKey(deployed.data.subarray(13, 45)).toBase58() : null;
    const binary = await readFile(new URL('../target/deploy/gridsupport.so', import.meta.url));
    console.log('deployment:', {programData: programData.toBase58(), slot: deployed.data.readBigUInt64LE(4).toString(), authority,
      localBinaryMatches: deployed.data.subarray(45, 45 + binary.length).equals(binary), localSha256: createHash('sha256').update(binary).digest('hex')});
    if (process.env.GRIDSUPPORT_DUMP_PATH) await writeFile(process.env.GRIDSUPPORT_DUMP_PATH, deployed.data.subarray(45));
    console.log('upgrade estimate:', {binaryBytes: binary.length, programDataCapacity: deployed.data.length - 45,
      temporaryBufferRentLamports: await connection.getMinimumBalanceForRentExemption(binary.length + 37),
      additionalProgramRentLamports: Math.max(0, await connection.getMinimumBalanceForRentExemption(Math.max(deployed.data.length, binary.length + 45)) - deployed.lamports),
      transactionFeeBudgetLamports: 10000000});
    const mint = await getMint(connection, mintAddress, 'confirmed', TOKEN_PROGRAM_ID);
    console.log('mint:', {address: mintAddress.toBase58(), tokenProgram: TOKEN_PROGRAM_ID.toBase58(), decimals: mint.decimals,
      authority: mint.mintAuthority?.toBase58(), supply: mint.supply.toString(), freezeAuthority: mint.freezeAuthority?.toBase58()});
    const signerPath = process.env.GRIDSUPPORT_OPERATOR_KEYPAIR || `${process.env.HOME}/.config/solana/id.json`;
    const operator = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(await readFile(signerPath, 'utf8')))).publicKey;
    const wallets = [['operator', operator], ['rider', new PublicKey('DAoW97hEsPNHYB8rP7FpwgiNUiMwMH5nrvqtJdPyY84V')]];
    if (process.argv[2]) wallets.push(['fan', new PublicKey(process.argv[2])]);
    for (const [role, wallet] of wallets) {
      const accounts = await connection.getTokenAccountsByOwner(wallet, {mint: mintAddress});
      console.log(role, {address: wallet.toBase58(), lamports: await connection.getBalance(wallet),
        ata: getAssociatedTokenAddressSync(mintAddress, wallet).toBase58(),
        tokenAccounts: accounts.value.map(({pubkey, account}) => ({address: pubkey.toBase58(), units: account.data.readBigUInt64LE(64).toString()}))});
    }
    const accounts = await connection.getProgramAccounts(programId);
    console.log('existing accounts:', accounts.map(({pubkey, account}) => ({address: pubkey.toBase58(), size: account.data.length,
      type: idl.accounts.find(item => Buffer.from(item.discriminator).equals(account.data.subarray(0, 8)))?.name || 'unknown'})));
    console.log('rent lamports:', {ata: await connection.getMinimumBalanceForRentExemption(165), receipt: await connection.getMinimumBalanceForRentExemption(226)});
  } catch {
    console.error('Read-only inspection failed. Check network access, configured RPC, and operator keypair path (details redacted).');
    process.exitCode = 1;
  }
}
