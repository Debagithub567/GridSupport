import {useEffect, useRef, useState} from 'react';
import {PublicKey} from '@solana/web3.js';
import type {FormEvent} from 'react';
import {ArrowUpRight, Check, LoaderCircle} from 'lucide-react';
import type {IntegrationView} from './chain/useConnectedData';
import {explorerTransactionUrl} from './chain/explorer';
import {money} from './model';
import {useConnection} from '@solana/wallet-adapter-react';
import {fanError, fetchTokenBalances, formatMockUsdc, parseMockUsdc} from './chain/fanTransactions';
import type {TokenBalances} from './chain/fanTransactions';
import {completedContributionCount} from './chain/fanReceipts';

export default function FanSupport({integration}: {integration: IntegrationView}) {
  const {connection} = useConnection();
  const [balances, setBalances] = useState<TokenBalances | null>(null);
  const [balanceError, setBalanceError] = useState('');
  const [paidAmount, setPaidAmount] = useState(0n);
  const [amount, setAmount] = useState('');
  const [error, setError] = useState('');
  const [stage, setStage] = useState('');
  const [signature, setSignature] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const locked = useRef(false);
  const state = integration.state;
  const expenses = state?.expenses || [];
  const selected = expenses.find(item => item.id === state?.selectedExpenseId) || expenses[0];
  useEffect(() => {
    let active = true; setBalances(null); setBalanceError('');
    if (!integration.snapshot) return;
    fetchTokenBalances(connection, integration.walletAddress ? new PublicKey(integration.walletAddress) : null, integration.snapshot.rider)
      .then(value => {if (active) setBalances(value);})
      .catch(reason => {if (active) setBalanceError(fanError(reason));});
    return () => {active = false;};
  }, [connection, integration.walletAddress, integration.snapshot, confirmed]);
  const completed = completedContributionCount(integration.receipts || [], integration.walletAddress);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (locked.current || integration.writing) return;
    locked.current = true;
    try {
      if (!integration.walletAddress) throw new Error('Connect your Fan wallet to support this rider.');
      if (integration.status !== 'ready' || integration.directoryStatus !== 'ready' || !selected)
        throw new Error('Select a registered Rider and one of their verified expenses.');
      const units = parseMockUsdc(amount);
      setBusy(true); setError(''); setConfirmed(false); setSignature('');
      const result = await integration.runFanAction(selected.id, units, progress => {
        setStage(progress.stage.replace('-', ' '));
        if (progress.signature) setSignature(progress.signature);
      });
      setSignature(result.signature);
      setStage('confirmed');
      setPaidAmount(result.amount);
      setConfirmed(true);
      setAmount('');
    } catch (reason) {
      setConfirmed(false);
      setError(fanError(reason).replace('merchant sponsorship', 'expense support'));
    } finally {
      locked.current = false;
      setBusy(false);
    }
  };

  const transactionUrl = signature ? explorerTransactionUrl(signature, integration.cluster) : null;
  return <div className="fan-support">
    <div className="panel-label">FAN / FUND A RACING EXPENSE</div>
    {!selected && <p className="input-help" role="status">Select a Rider above to view verified racing expenses.</p>}
    <form className="support-form" onSubmit={submit}>
      <label className="field-label" htmlFor="fan-expense">01 / CHOOSE A RIDER EXPENSE</label>
      <select id="fan-expense" className="gs-input" value={selected?.id || ''} disabled={!expenses.length || busy}
        onChange={event => { integration.selectExpense(event.target.value); setError(''); setConfirmed(false); setSignature(''); }}>
        {expenses.map(expense => <option key={expense.id} value={expense.id}>
          {expense.title}
        </option>)}
      </select>
      {selected && <div className="selected-support-overview"><img src={`/images/${selected.image}.jpg`} alt=""/>
        <div><span>VERIFIED RIDER EXPENSE</span><h3>{selected.title}</h3>
          <p>{money(selected.requiredCents)} estimated in-kind value · token support tracked separately</p></div></div>}
      <label className="field-label" htmlFor="fan-support-amount">02 / CONTRIBUTION IN gsUSDC</label>
      <div className="gs-money-input"><span>◎</span><input id="fan-support-amount" inputMode="decimal" placeholder="Enter amount"
        value={amount} onChange={event => { setAmount(event.target.value); setError(''); }}
        disabled={busy || !selected} required/><small>gsUSDC</small></div>
      <p className="input-help">{balances ? `Available: ${formatMockUsdc(balances.fan)}` : balanceError || 'Reading token balance…'}</p>
      {balances?.fan === 0n && <p className="input-help">{balances.fanAtaExists ? 'Your gsUSDC account is empty.' : 'Your Fan wallet needs a gsUSDC account.'} Give the authorized test-token issuer your public wallet address to create or fund it.</p>}
      <button type="button" className="text-link" disabled={busy} onClick={integration.refresh}>REFRESH BALANCES &amp; RECEIPTS</button>
      <p className="input-help">Your wallet transfers mock gsUSDC directly to this rider. Token payments do not change EUR in-kind coverage and need no rider acknowledgement.</p>
      {stage && busy && <p role="status">{stage}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}
      <button className="cta support-confirm" type="submit" disabled={busy || integration.writing || !integration.walletAddress ||
        integration.status !== 'ready' || integration.directoryStatus !== 'ready' || !selected || !balances}>
        {busy ? <><LoaderCircle className="spinning" size={17}/> VERIFYING SUPPORT…</> : <>SUPPORT RIDER <ArrowUpRight size={17}/></>}
      </button>
    </form>
    {confirmed && <div className="saved-feedback fan-support-success" role="status"><Check size={17}/>
      <span>Thanks for supporting my racing! Payment received: {formatMockUsdc(paidAmount)}. Transfer and receipt verified.</span>
      {transactionUrl && <a href={transactionUrl} target="_blank" rel="noopener noreferrer">View on Solana Explorer ↗</a>}
      {!transactionUrl && signature && <code>{signature}</code>}
    </div>}
    {integration.supportError && <p className="form-error" role="alert">Completed contributions could not be refreshed: {integration.supportError}</p>}
    {completed > 0 && <p className="saved-feedback"><Check size={17}/> VERIFIED SUPPORTER · {completed} completed token contribution{completed === 1 ? '' : 's'} to this rider</p>}
    {!confirmed && signature && error && <p className="input-help">Transaction signature: <code>{signature}</code>{transactionUrl && <a href={transactionUrl} target="_blank" rel="noopener noreferrer"> View transaction ↗</a>}</p>}
  </div>;
}
