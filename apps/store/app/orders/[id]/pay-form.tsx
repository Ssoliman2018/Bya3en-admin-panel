'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';

import { errorText } from '~/lib/errors';
import { getSupabaseBrowser } from '~/lib/supabase-browser';

export function PayForm({ orderId }: { orderId: string }) {
  const router = useRouter();
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clean = reference.replace(/\s/g, '');
  const ok = /^[A-Za-z0-9-]{6,40}$/.test(clean);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!ok || busy) return;
    setBusy(true);
    setError(null);
    const { error: err } = await getSupabaseBrowser().rpc(
      'submit_payment_reference',
      {
        p_order_id: orderId,
        p_reference: clean,
      },
    );
    if (err) {
      setError(errorText(err));
      setBusy(false);
      return;
    }
    router.refresh();
  }

  return (
    <form className="stack" onSubmit={submit}>
      <div className="field">
        <label htmlFor="ref">حوّلت؟ اكتب رقم العملية</label>
        <input
          id="ref"
          className="input"
          dir="ltr"
          placeholder="رقم العملية من رسالة التحويل"
          value={reference}
          onChange={(e) => setReference(e.target.value)}
        />
      </div>
      {error ? <div className="error">{error}</div> : null}
      <button type="submit" className="btn" disabled={!ok || busy}>
        {busy ? 'لحظة…' : 'بعت رقم العملية'}
      </button>
    </form>
  );
}
