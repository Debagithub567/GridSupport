import {useState} from 'react';
import {Check} from 'lucide-react';
import type {IntegrationView} from './chain/useConnectedData';
import {money} from './model';
import {formatMockUsdc} from './chain/fanTransactions';

export default function SupportLifecycle({integration, role}: {integration: IntegrationView; role: string}) {
  const [error, setError] = useState('');
  const receipts = integration.receipts || [];
  const deliveries = integration.deliveries || [];
  const commitments = integration.snapshot?.expenses.flatMap(expense => expense.sponsorships.map(sponsorship => ({expense, sponsorship}))) || [];
  const shown = role === 'shop' ? commitments.filter(item => item.sponsorship.merchant.toBase58() === integration.walletAddress) : commitments;
  const received = shown.filter(item => deliveries.some(record => record.sponsorship === item.sponsorship.address.toBase58()));
  return <section className="refined-activity support-lifecycle" aria-label="Completed support">
    <h3>{role === 'shop' ? 'Your in-kind deliveries' : 'Support received'}</h3>
    {integration.supportError && <p className="form-error" role="alert">Completed support could not be fully refreshed: {integration.supportError} <button onClick={integration.refresh}>Refresh</button></p>}
    {error && <p className="form-error" role="alert">{error}</p>}
    {role === 'shop' && received.length > 0 && <p className="saved-feedback"><Check size={15}/> VERIFIED SUPPORTER · {received.length} rider-confirmed deliver{received.length === 1 ? 'y' : 'ies'}</p>}
    {shown.map(({expense, sponsorship}) => {
      const confirmed = deliveries.some(record => record.sponsorship === sponsorship.address.toBase58());
      return <div className="support-entry" key={sponsorship.address.toBase58()}><div><strong>{integration.state?.expenses.find(item => item.id === expense.address.toBase58())?.title || 'Racing expense'}</strong>
        <small>{money(Number(sponsorship.amountCents))} in-kind · {sponsorship.merchant.toBase58().slice(0, 8)}…</small>
        <span>{confirmed ? 'Delivery received · rider confirmed' : 'Awaiting rider delivery confirmation'}</span></div>
        {role === 'racer' && !confirmed && <button className="text-link" disabled={integration.writing} onClick={async () => {
          setError(''); try {await integration.confirmDelivery(sponsorship.address.toBase58());} catch (reason) {setError(String(reason instanceof Error ? reason.message : reason));}
        }}>CONFIRM RECEIVED</button>}{confirmed && <Check size={16}/>}</div>;
    })}
    {!shown.length && <p>No in-kind commitments recorded{role === 'shop' ? ' for this wallet' : ''}.</p>}
    {role === 'racer' && <><h3>Verified token payments</h3><p>Mock gsUSDC is recorded separately from EUR coverage. Payments are complete without rider acknowledgement.</p>
      {receipts.length ? receipts.map(receipt => <div className="support-entry" key={receipt.address}><Check size={16}/><div>
        <strong>Payment received · {formatMockUsdc(BigInt(receipt.amount))}</strong><small>VERIFIED SUPPORTER · {receipt.fan.slice(0, 8)}… · {receipt.expense ? integration.state?.expenses.find(item => item.id === receipt.expense)?.title || 'Racing expense' : 'Direct rider support'}</small>
      </div></div>) : <p>No verified token payments yet.</p>}</>}
  </section>;
}
