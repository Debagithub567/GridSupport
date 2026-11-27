import {PublicKey, SystemProgram, Transaction} from '@solana/web3.js';
import type {Connection} from '@solana/web3.js';
import type {Program, BN} from '@anchor-lang/core';
import type {Gridsupport} from './gridsupport';
import type {ChainSnapshot} from './accounts';
import type {RiderSend} from './riderTransactions';
import {riderProfilePda} from './pdas';

export type DeliveryRecord = {sponsorship: string; rider: string; receivedAt: string};
export const deliveryPda = (sponsorship: PublicKey, programId: PublicKey) =>
  PublicKey.findProgramAddressSync([new TextEncoder().encode('delivery'), sponsorship.toBytes()], programId)[0];

export async function verifiedDeliveries(program: Program<Gridsupport>, snapshot: ChainSnapshot): Promise<DeliveryRecord[]> {
  const sponsorships = snapshot.expenses.flatMap(expense => expense.sponsorships);
  const deliveries: DeliveryRecord[] = [];
  for (let start = 0; start < sponsorships.length; start += 100) {
    const batch = sponsorships.slice(start, start + 100);
    const addresses = batch.map(item => deliveryPda(item.address, program.programId));
    const records = await program.provider.connection.getMultipleAccountsInfo(addresses, 'confirmed');
    records.forEach((record, index) => {
      if (!record) return;
      if (!record.owner.equals(program.programId)) throw new Error('Delivery receipt has the wrong owner.');
      const paid = program.coder.accounts.decode<{sponsorship: PublicKey; rider: PublicKey; receivedAt: BN; bump: number}>('delivery', record.data);
      const [, bump] = PublicKey.findProgramAddressSync([
        new TextEncoder().encode('delivery'), batch[index].address.toBytes()], program.programId);
      if (!paid.sponsorship.equals(batch[index].address) || !paid.rider.equals(snapshot.rider) || paid.bump !== bump)
        throw new Error('Delivery receipt does not match the sponsorship owner.');
      deliveries.push({sponsorship: paid.sponsorship.toBase58(), rider: paid.rider.toBase58(), receivedAt: paid.receivedAt.toString()});
    });
  }
  return deliveries;
}

export async function acknowledgeDelivery(ctx: {program: Program<Gridsupport>; connection: Connection; rider: PublicKey; send: RiderSend},
  snapshot: ChainSnapshot, sponsorship: PublicKey): Promise<string> {
  if (!ctx.rider.equals(snapshot.rider)) throw new Error('Only the owning rider can confirm delivery.');
  const expense = snapshot.expenses.find(item => item.sponsorships.some(record => record.address.equals(sponsorship)));
  if (!expense) throw new Error('Select a sponsorship belonging to this rider.');
  const delivery = deliveryPda(sponsorship, ctx.program.programId);
  const ix = await ctx.program.methods.acknowledgeDelivery().accountsStrict({rider: ctx.rider,
    riderProfile: riderProfilePda(ctx.rider), season: snapshot.seasonAddress, expense: expense.address,
    sponsorship, delivery, systemProgram: SystemProgram.programId}).instruction();
  const latest = await ctx.connection.getLatestBlockhash('confirmed');
  const tx = new Transaction({feePayer: ctx.rider, ...latest}).add(ix);
  const signature = await ctx.send(tx, ctx.connection);
  const confirmed = await ctx.connection.confirmTransaction({signature, ...latest}, 'confirmed');
  if (confirmed.value.err) throw new Error('Delivery acknowledgement transaction failed.');
  for (let attempt = 0; attempt < 5; attempt++) {
    const deliveries = await verifiedDeliveries(ctx.program, snapshot);
    if (deliveries.some(item => item.sponsorship === sponsorship.toBase58())) return signature;
    if (attempt < 4) await new Promise(resolve => setTimeout(resolve, 400));
  }
  throw new Error(`Transaction ${signature} confirmed, but delivery could not be verified. Refresh before retrying.`);
}
