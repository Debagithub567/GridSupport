import test from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {BN} from '@anchor-lang/core';
import {Connection, Keypair, PublicKey, SystemProgram} from '@solana/web3.js';
import {createGridProgram} from '../src/chain/program.ts';
import {fetchSharedExpense} from '../src/chain/sharedExpense.ts';
import {expensePda, seasonPda, riderProfilePda, sponsorshipPda} from '../src/chain/pdas.ts';
import {expenseSupportLink, parseExpenseLink} from '../src/chain/expenseLinks.ts';
import {copyShareLink, nativeShare, whatsappShareUrl} from '../src/chain/sharing.ts';
import {snapshotToViewState} from '../src/chain/accounts.ts';

async function fixture() {
  const connection = new Connection('http://127.0.0.1:8899', 'confirmed');
  const program = createGridProgram(connection);
  const rider = Keypair.generate().publicKey, merchant = Keypair.generate().publicKey;
  const profile = riderProfilePda(rider), season = seasonPda(profile), expense = expensePda(season, 2n);
  const sponsorship = sponsorshipPda(expense, 0n);
  const records = new Map([[program.programId.toBase58(), {executable:true}]]);
  const put = async (key, type, value) => records.set(key.toBase58(), {data:await program.coder.accounts.encode(type,value), owner:program.programId});
  await put(profile,'riderProfile',{rider,bump:0});
  await put(season,'season',{rider,seasonId:new BN(1),budgetCents:new BN(100000),titleHash:Array(32).fill(7),status:1,expenseCount:new BN(3),bump:0});
  const progress = async cents => {
    await put(expense,'expense',{season,expenseId:new BN(2),estimatedCostCents:new BN(20000),committedCoverageCents:new BN(cents),sponsorshipCount:new BN(1),category:4,descriptionHash:Array(32).fill(8),bump:0});
    await put(sponsorship,'sponsorship',{expense,merchant,sponsorshipId:new BN(0),amountCents:new BN(cents),createdAt:new BN(0),bump:0});
  };
  await progress(12000);
  const reads=[];
  connection.getAccountInfo=async key=>{reads.push(key.toBase58());return records.get(key.toBase58())||null};
  connection.getMultipleAccountsInfo=async keys=>Promise.all(keys.map(key=>connection.getAccountInfo(key)));
  connection.getProgramAccounts=()=>{throw new Error('Sharing must not depend on directory or new account scans')};
  return {program,rider,expense,season,profile,records,progress,reads};
}

test('public link resolves its actual PDA without a wallet or directory and refreshes verified old-layout progress', async()=>{
  const f=await fixture();
  const link=new URL(expenseSupportLink(f.rider.toBase58(),f.expense.toBase58()),'https://example.test');
  assert.equal(link.pathname,`/expense/${f.expense.toBase58()}`);
  const parsed=parseExpenseLink(link.search,link.pathname);
  let snapshot=await fetchSharedExpense(f.program,parsed);
  assert.equal(snapshot.rider.toBase58(),f.rider.toBase58());
  assert.equal(snapshot.expenses[0].committedCoverageCents,12000n);
  const view=snapshotToViewState(snapshot);
  assert.equal(view.expenses[0].title,'Expense #3','no invented custom metadata');
  assert.equal(view.expenses[0].description,'Racing expense');
  await f.progress(15000);
  snapshot=await fetchSharedExpense(f.program,parsed);
  assert.equal(snapshot.expenses[0].committedCoverageCents,15000n);
  assert.ok(f.reads.every(key=>f.records.has(key)),'no token, receipt or delivery reads');
});

test('missing, wrong-owner, invalid relationship and cross-rider links fail clearly', async()=>{
  const f=await fixture();const link={rider:f.rider.toBase58(),expense:f.expense.toBase58()};
  await assert.rejects(fetchSharedExpense(f.program,{...link,expense:Keypair.generate().publicKey.toBase58()}),/does not exist/);
  await assert.rejects(fetchSharedExpense(f.program,{...link,rider:Keypair.generate().publicKey.toBase58()}),/does not belong/);
  const original=f.records.get(link.expense);
  f.records.set(link.expense,{...original,owner:SystemProgram.programId});
  await assert.rejects(fetchSharedExpense(f.program,link),/wrong program owner/);
  f.records.set(link.expense,original);
  const fake=Keypair.generate().publicKey.toBase58();f.records.set(fake,original);
  await assert.rejects(fetchSharedExpense(f.program,{...link,expense:fake}),/valid relationship/);
});

test('link parser rejects wrong network/program, invalid and conflicting identities; legacy links remain readable',()=>{
  const rider=Keypair.generate().publicKey.toBase58(),expense=Keypair.generate().publicKey.toBase58();
  const url=new URL(expenseSupportLink(rider,expense),'https://example.test');
  assert.deepEqual(parseExpenseLink(`?rider=${rider}&expense=${expense}&cluster=localnet`),{rider,expense});
  assert.throws(()=>parseExpenseLink(url.search,'/expense/nope'),/invalid/);
  assert.throws(()=>parseExpenseLink(url.search+'&rider='+rider,url.pathname),/conflicting/);
  assert.throws(()=>parseExpenseLink(url.search.replace('localnet','devnet'),url.pathname),/another network/);
  url.searchParams.set('program',SystemProgram.programId.toBase58());
  assert.throws(()=>parseExpenseLink(url.search,url.pathname),/another GridSupport program/);
});

test('Copy, WhatsApp and native sharing fall back honestly; native cancellation does not copy',async()=>{
  const dom=new JSDOM('<input id="focus">',{url:'https://example.test'});
  const previous={};for(const key of ['window','document','navigator']){previous[key]=Object.getOwnPropertyDescriptor(globalThis,key);Object.defineProperty(globalThis,key,{value:dom.window[key],configurable:true});}
  try {
    const data={title:'Expense',text:'View current progress',url:'https://example.test/expense/actual?cluster=devnet'};
    let copied='';Object.defineProperty(navigator,'clipboard',{value:{writeText:async value=>{copied=value}},configurable:true});
    assert.equal(await copyShareLink(data.url),'copied');assert.equal(copied,data.url);
    const whatsapp=new URL(whatsappShareUrl(data));assert.equal(whatsapp.origin,'https://wa.me');assert.equal(whatsapp.searchParams.get('text'),data.text+'\n'+data.url);
    navigator.share=async value=>assert.deepEqual(value,data);assert.equal(await nativeShare(data),'shared');
    navigator.share=async()=>{throw new DOMException('Cancelled','AbortError')};copied='';assert.equal(await nativeShare(data),'cancelled');assert.equal(copied,'');
    navigator.share=undefined;assert.equal(await nativeShare(data),'copied');
    navigator.share=async()=>{throw new Error('Unavailable')};assert.equal(await nativeShare(data),'copied');
    navigator.canShare=()=>false;assert.equal(await nativeShare(data),'copied');
    Object.defineProperty(navigator,'clipboard',{value:{writeText:async()=>{throw new Error('Denied')}},configurable:true});
    document.execCommand=()=>true;assert.equal(await copyShareLink(data.url),'copied');
    document.execCommand=()=>false;assert.equal(await copyShareLink(data.url),'manual');
    assert.equal(document.querySelectorAll('textarea').length,0,'temporary copy control is removed');
  } finally {for(const key of ['window','document','navigator']){if(previous[key])Object.defineProperty(globalThis,key,previous[key]);else delete globalThis[key];}dom.window.close();}
});
