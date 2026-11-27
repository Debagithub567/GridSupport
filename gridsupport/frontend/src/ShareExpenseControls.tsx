import {useRef, useState} from 'react';
import {expenseSupportLink} from './chain/expenseLinks';
import {copyShareLink, nativeShare, whatsappShareUrl} from './chain/sharing';

export default function ShareExpenseControls({rider, expense}: {rider: string; expense: string}) {
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const url = new URL(expenseSupportLink(rider, expense), window.location.origin).href;
  const data = {title: 'GridSupport racing expense', text: 'View this rider’s racing expense and current in-kind commitments on GridSupport.', url};
  const act = async (native: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await (native ? nativeShare(data) : copyShareLink(url));
      setStatus(result === 'copied' ? 'Link copied.' : result === 'shared' ? 'Shared.' : result === 'cancelled' ? 'Sharing cancelled.' : 'Copy is unavailable. Select and copy the link below.');
      if (result === 'manual') {input.current?.focus(); input.current?.select();}
    } finally {setBusy(false);}
  };
  return <div className="expense-sharing" aria-label="Share this expense">
    <div className="expense-share-actions"><button type="button" className="text-link" disabled={busy} onClick={()=>act(false)}>COPY LINK</button>
      <a className="text-link" href={whatsappShareUrl(data)} target="_blank" rel="noopener noreferrer">WHATSAPP ↗</a>
      <button type="button" className="text-link" disabled={busy} onClick={()=>act(true)}>SHARE ↗</button></div>
    <label className="field-label">EXPENSE LINK<input ref={input} className="gs-input" aria-label="Expense share URL" readOnly value={url} onFocus={event=>event.target.select()}/></label>
    <p role="status" aria-live="polite">{status}</p>
  </div>;
}
