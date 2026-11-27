import {useEffect, useMemo, useState} from 'react';
import {useConnection} from '@solana/wallet-adapter-react';
import {createGridProgram} from './chain/program';
import {parseExpenseLink} from './chain/expenseLinks';
import {fetchSharedExpense} from './chain/sharedExpense';
import {snapshotToViewState} from './chain/accounts';
import {riderName, verifiedExpenseMetadata, verifiedSeasonTitle} from './chain/metadata';
import {expenseCategories} from './chain/categories';
import {cluster} from './chain/config';
import {money, totals} from './model';
import type {Expense} from './model';
import type {ChainSnapshot} from './chain/accounts';
import ShareExpenseControls from './ShareExpenseControls';

type VerifiedView = {snapshot: ChainSnapshot; expense: Expense; covered: number; remaining: number; progress: number;
  name: string; season: string; custom: boolean; verifiedAt: string};
export default function SharedExpensePage({route}: {route: string}) {
  const {connection} = useConnection();
  const program = useMemo(()=>createGridProgram(connection), [connection]);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{route: string; view: VerifiedView | null; error: string; loading: boolean}>({route: '', view: null, error: '', loading: true});
  useEffect(()=>{
    let active = true, reading = false;
    const load = async () => {
      if (reading) return;
      reading = true;
      setResult(previous=>({route, view: previous.route === route ? previous.view : null, error: '', loading: true}));
      try {
        const url = new URL(route, window.location.origin);
        const link = parseExpenseLink(url.search, url.pathname);
        if (!link) throw new Error('This expense link is incomplete.');
        const snapshot = await fetchSharedExpense(program, link);
        const record = snapshot.expenses[0];
        const metadata = await verifiedExpenseMetadata(record.address.toBase58(), record.descriptionHash, record.category);
        const state = snapshotToViewState(snapshot, record.address.toBase58(), {expenses: metadata ? {[record.address.toBase58()]: metadata} : {}});
        const title = snapshot.seasonTitleHash ? await verifiedSeasonTitle(snapshot.seasonAddress.toBase58(), snapshot.seasonTitleHash) : undefined;
        const amounts = totals(state, record.address.toBase58());
        const address = snapshot.rider.toBase58();
        const view = {snapshot, expense: state.expenses[0], covered: amounts.covered, remaining: amounts.remaining,
          progress: amounts.progress, name: riderName(address) || `Rider ${address.slice(0,4)}…${address.slice(-4)}`,
          season: title || 'Racing season', custom: !!metadata, verifiedAt: new Date().toLocaleTimeString()};
        if (active) setResult({route, view, error: '', loading: false});
      } catch (reason) {
        if (active) setResult(previous=>({route, view: previous.route === route ? previous.view : null,
          error: reason instanceof Error ? reason.message : 'Unable to read this expense from Solana.', loading: false}));
      } finally {reading = false;}
    };
    void load();
    const timer = window.setInterval(()=>{void load();}, 20000);
    const refresh = () => {if (document.visibilityState === 'visible') void load();};
    window.addEventListener('focus', refresh);
    window.addEventListener('online', refresh);
    return ()=>{active=false; window.clearInterval(timer); window.removeEventListener('focus',refresh); window.removeEventListener('online',refresh);};
  }, [route, program, revision]);
  const current = result.route === route ? result : {view: null, error: '', loading: true};
  const view = current.view;
  return <main id="main" className="dashboard refined-dashboard shared-expense-page">
    <div className="dash-top"><a className="text-link" href="/shop">← EXPLORE RIDERS</a><span className="preview-indicator">SOLANA {cluster.toUpperCase()} · PUBLIC EXPENSE</span></div>
    <div className="dash-heading"><div><div className="eyebrow">ONE NEED. A SHARED START.</div><h1>BEHIND THE NEXT LAP.</h1><p>View this expense without connecting a wallet.</p></div></div>
    {current.error && <div className="form-error" role="alert"><strong>{view ? 'Progress could not be refreshed.' : 'Expense unavailable.'}</strong> {current.error} {view && 'The values below are from the last successful read.'}</div>}
    {!view && current.loading && <p role="status">Loading the linked expense from Solana…</p>}
    <button type="button" className="text-link" disabled={current.loading} onClick={()=>setRevision(value=>value+1)}>REFRESH PROGRESS</button>
    {view && <div className="dash-layout"><aside className="dash-profile"><img src={`/images/${view.expense.image}.jpg`} alt="Illustrative racing expense photograph"/>
      <div className="dash-profile-copy"><span className="eyebrow">THE RIDER</span><h2>{view.name}</h2><p>{view.season}</p><small>Names and custom labels, when available, are saved in this browser.</small></div></aside>
      <section className="dash-panel refined-panel" aria-label="Shared expense details"><div className="panel-label">VERIFIED EXPENSE / #{view.snapshot.expenses[0].expenseId + 1n}</div>
        <h2>{view.expense.title}</h2><p>{view.custom ? view.expense.description : `${expenseCategories.find(item=>item.value===view.snapshot.expenses[0].category)?.label || 'Racing expense'} · Custom description unavailable in this browser.`}</p>
        <div className="expense-metrics"><div><small>ESTIMATED VALUE</small><strong>{money(view.expense.requiredCents)}</strong></div><div><small>IN-KIND COMMITTED</small><strong className="lime-text">{money(view.covered)}</strong></div><div><small>STILL UNCOMMITTED</small><strong>{money(view.remaining)}</strong></div></div>
        <div className="bar refined-bar" role="progressbar" aria-label="In-kind commitment progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={view.progress}><span style={{width:`${view.progress}%`}}/></div>
        <p>{view.progress.toFixed(1)}% committed · {view.snapshot.expenses[0].sponsorships.length} recorded sponsorship{view.snapshot.expenses[0].sponsorships.length===1?'':'s'}</p>
        <p className="input-help">In-kind commitments are promises of goods or services, not proof of payment or delivery. Token contributions are separate.</p>
        <p className="input-help" role="status">{current.loading ? 'Refreshing on-chain progress…' : `Last verified at ${view.verifiedAt}. Refreshes every 20 seconds.`}</p>
        <details><summary>Verified account addresses</summary><p>Rider: <code>{view.snapshot.rider.toBase58()}</code></p><p>Expense PDA: <code>{view.expense.id}</code></p></details>
        <ShareExpenseControls key={view.expense.id} rider={view.snapshot.rider.toBase58()} expense={view.expense.id}/>
      </section></div>}
  </main>;
}
