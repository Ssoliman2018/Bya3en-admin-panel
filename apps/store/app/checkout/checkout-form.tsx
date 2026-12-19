'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  errorCode,
  errorText,
  METHOD_AR,
  normalizePhone,
  PHONE_RE,
} from '~/lib/errors';
import { egp } from '~/lib/format';
import { getSupabaseBrowser } from '~/lib/supabase-browser';

export type CartLine = {
  productId: string;
  slug: string | null;
  name: string;
  image: string | null;
  options: string;
  qty: number;
  colorIndex: number | null;
  sizeIndex: number | null;
};

type Address = {
  id: string;
  label: string;
  recipient_name: string;
  phone: string;
  governorate_id: string;
  area: string;
  street: string;
  building: string | null;
  floor: string | null;
  apartment: string | null;
  landmark: string | null;
};

type Quote = {
  lines: Array<{
    unit_price_egp: number;
    list_price_egp: number;
    via_link: boolean;
    link_customer_pct: number | null;
  }>;
  governorate_ar: string;
  delivery_days_min: number | null;
  delivery_days_max: number | null;
  list_total_egp: number;
  discount_egp: number;
  subtotal_egp: number;
  shipping_egp: number;
  service_fee_egp: number;
  total_egp: number;
};

function hoursAr(n: number) {
  if (n === 1) return 'ساعة';
  if (n === 2) return 'ساعتين';
  return n <= 10 ? `${n} ساعات` : `${n} ساعة`;
}

const EMPTY_ADDRESS = {
  recipient_name: '',
  phone: '',
  governorate_id: '',
  area: '',
  street: '',
  building: '',
  floor: '',
  apartment: '',
  landmark: '',
};

export function CheckoutForm({
  line,
  clicks,
  email,
  profile,
  addresses,
  governorates,
  payments,
}: {
  line: CartLine;
  clicks: string[];
  email: string;
  profile: { full_name: string; phone: string } | null;
  addresses: Address[];
  governorates: Array<{ id: string; name: string; deliverable: boolean }>;
  payments: {
    methods: Array<{ method: 'instapay' | 'wallet'; pay_to: string }>;
    hold_hours: number;
  };
}) {
  const router = useRouter();
  const supabase = getSupabaseBrowser();

  const [name, setName] = useState(profile?.full_name ?? '');
  const [phone, setPhone] = useState(profile?.phone ?? '');
  const [addressId, setAddressId] = useState<string | 'new'>(
    addresses[0]?.id ?? 'new',
  );
  const [draft, setDraft] = useState({
    ...EMPTY_ADDRESS,
    recipient_name: profile?.full_name ?? '',
    phone: profile?.phone ?? '',
  });
  const [method, setMethod] = useState<'instapay' | 'wallet' | null>(
    payments.methods[0]?.method ?? null,
  );
  const [quoteState, setQuote] = useState<Quote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [requestId] = useState(() => crypto.randomUUID());

  const items = useMemo(
    () => [
      {
        product_id: line.productId,
        qty: line.qty,
        ...(line.colorIndex != null ? { color_index: line.colorIndex } : {}),
        ...(line.sizeIndex != null ? { size_index: line.sizeIndex } : {}),
      },
    ],
    [line],
  );

  const governorateId =
    addressId === 'new'
      ? draft.governorate_id
      : (addresses.find((a) => a.id === addressId)?.governorate_id ?? '');

  const loadQuote = useCallback(async () => {
    if (!governorateId) return null;
    const { data, error: err } = await supabase.rpc('quote_cart', {
      p_items: items,
      p_governorate: governorateId,
      p_clicks: clicks,
    });
    if (err) {
      setQuote(null);
      setQuoteError(errorText(err));
      return null;
    }
    setQuoteError(null);
    setQuote(data as unknown as Quote);
    return data as unknown as Quote;
  }, [supabase, items, governorateId, clicks]);

  useEffect(() => {
    void loadQuote();
  }, [loadQuote]);

  // A quote from an earlier governorate does not count once the address has none.
  const quote = governorateId ? quoteState : null;

  const needsProfile = !profile;
  const profileOk =
    name.trim().length >= 3 && PHONE_RE.test(normalizePhone(phone));
  // The recipient is the buyer unless someone else is written.
  const recipientName = draft.recipient_name.trim() || name.trim();
  const recipientPhone = normalizePhone(draft.phone || phone);
  const draftOk =
    recipientName.length >= 3 &&
    PHONE_RE.test(recipientPhone) &&
    !!draft.governorate_id &&
    draft.area.trim().length >= 2 &&
    draft.street.trim().length >= 3;
  const canSubmit =
    !!quote &&
    !!method &&
    (!needsProfile || profileOk) &&
    (addressId !== 'new' || draftOk) &&
    !busy;

  const viaLink = quote?.lines.some((l) => l.via_link) ?? false;

  async function placeOrder() {
    if (!canSubmit || !quote || !method) return;
    setBusy(true);
    setError(null);
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) throw new Error('not_signed_in');

      if (needsProfile) {
        const { error: err } = await supabase.from('customers').insert({
          id: user.id,
          full_name: name.trim(),
          phone: normalizePhone(phone),
        });
        if (err) throw err;
      }

      let useAddress = addressId;
      if (addressId === 'new') {
        const { data, error: err } = await supabase
          .from('addresses')
          .insert({
            customer_id: user.id,
            label: 'البيت',
            recipient_name: recipientName,
            phone: recipientPhone,
            governorate_id: draft.governorate_id,
            area: draft.area.trim(),
            street: draft.street.trim(),
            building: draft.building.trim() || '',
            floor: draft.floor.trim() || null,
            apartment: draft.apartment.trim() || null,
            landmark: draft.landmark.trim() || null,
            is_default: addresses.length === 0,
          })
          .select('id')
          .single();
        if (err) throw err;
        useAddress = data.id;
        setAddressId(data.id);
      }

      const { data, error: err } = await supabase.rpc('place_order', {
        p_items: items,
        p_address_id: useAddress,
        p_payment_method: method,
        p_expected_total: quote.total_egp,
        p_request_id: requestId,
        p_clicks: clicks,
      });
      if (err) throw err;
      const order = data as unknown as { order_id: string };
      router.push(`/orders/${order.order_id}`);
    } catch (err) {
      if (errorCode(err) === 'price_changed') void loadQuote();
      setError(errorText(err));
      setBusy(false);
    }
  }

  const set =
    (key: keyof typeof EMPTY_ADDRESS) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setDraft((d) => ({ ...d, [key]: e.target.value }));

  return (
    <div className="checkout">
      <div className="stack">
        <div
          className="card"
          style={{ display: 'flex', gap: 12, alignItems: 'center' }}
        >
          {line.image ? (
            <img
              src={line.image}
              alt=""
              style={{
                width: 64,
                height: 64,
                objectFit: 'cover',
                borderRadius: 10,
              }}
            />
          ) : null}
          <div>
            <div style={{ fontWeight: 700 }}>{line.name}</div>
            <div className="muted small">
              {line.options ? `${line.options} · ` : ''}الكمية{' '}
              <span className="num">{line.qty}</span>
            </div>
            {line.slug ? (
              <a href={`/p/${line.slug}`} className="link-btn small">
                غيّر الاختيارات
              </a>
            ) : null}
          </div>
        </div>

        {needsProfile ? (
          <div className="card stack">
            <h2>بياناتك</h2>
            <div className="muted small">
              داخل بـ <span dir="ltr">{email}</span>
            </div>
            <div className="row2">
              <div className="field">
                <label htmlFor="name">اسمك</label>
                <input
                  id="name"
                  className="input"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="phone">رقم موبايلك</label>
                <input
                  id="phone"
                  className="input"
                  dir="ltr"
                  inputMode="tel"
                  placeholder="01xxxxxxxxx"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
            </div>
          </div>
        ) : null}

        <div className="card stack">
          <h2>عنوان التوصيل</h2>
          {addresses.map((a) => (
            <label
              key={a.id}
              className={`choice ${addressId === a.id ? 'on' : ''}`}
            >
              <input
                type="radio"
                name="address"
                checked={addressId === a.id}
                onChange={() => setAddressId(a.id)}
              />
              <span>
                <b>{a.label}</b> · {a.recipient_name}
                <br />
                <span className="muted small">
                  {governorates.find((g) => g.id === a.governorate_id)?.name ??
                    a.governorate_id}{' '}
                  · {a.area} · {a.street}
                  {a.building ? ` · عمارة ${a.building}` : ''}
                </span>
              </span>
            </label>
          ))}
          {addresses.length > 0 ? (
            <label className={`choice ${addressId === 'new' ? 'on' : ''}`}>
              <input
                type="radio"
                name="address"
                checked={addressId === 'new'}
                onChange={() => setAddressId('new')}
              />
              <span>عنوان جديد</span>
            </label>
          ) : null}
          {addressId === 'new' ? (
            <div className="stack">
              <div className="row2">
                <div className="field">
                  <label htmlFor="a-recipient_name">اسم المستلم</label>
                  <input
                    id="a-recipient_name"
                    className="input"
                    placeholder={name || undefined}
                    value={draft.recipient_name}
                    onChange={set('recipient_name')}
                  />
                </div>
                <div className="field">
                  <label htmlFor="a-phone">موبايل المستلم</label>
                  <input
                    id="a-phone"
                    className="input"
                    placeholder={phone || undefined}
                    dir="ltr"
                    inputMode="tel"
                    value={draft.phone}
                    onChange={set('phone')}
                  />
                </div>
              </div>
              <div className="field">
                <label htmlFor="a-gov">المحافظة</label>
                <select
                  id="a-gov"
                  className="input"
                  value={draft.governorate_id}
                  onChange={set('governorate_id')}
                >
                  <option value="">اختار المحافظة</option>
                  {governorates.map((g) => (
                    <option key={g.id} value={g.id} disabled={!g.deliverable}>
                      {g.name}
                      {g.deliverable ? '' : ' (التوصيل لسه مش متاح)'}
                    </option>
                  ))}
                </select>
              </div>
              <div className="row2">
                <div className="field">
                  <label htmlFor="a-area">المنطقة</label>
                  <input
                    id="a-area"
                    className="input"
                    value={draft.area}
                    onChange={set('area')}
                  />
                </div>
                <div className="field">
                  <label htmlFor="a-street">الشارع</label>
                  <input
                    id="a-street"
                    className="input"
                    value={draft.street}
                    onChange={set('street')}
                  />
                </div>
              </div>
              <div className="row2">
                <div className="field">
                  <label htmlFor="a-building">العمارة</label>
                  <input
                    id="a-building"
                    className="input"
                    value={draft.building}
                    onChange={set('building')}
                  />
                </div>
                <div className="field">
                  <label>الدور والشقة</label>
                  <div className="row2">
                    <input
                      className="input"
                      placeholder="الدور"
                      value={draft.floor}
                      onChange={set('floor')}
                    />
                    <input
                      className="input"
                      placeholder="الشقة"
                      value={draft.apartment}
                      onChange={set('apartment')}
                    />
                  </div>
                </div>
              </div>
              <div className="field">
                <label htmlFor="a-landmark">علامة مميزة (اختياري)</label>
                <input
                  id="a-landmark"
                  className="input"
                  value={draft.landmark}
                  onChange={set('landmark')}
                />
              </div>
            </div>
          ) : null}
        </div>

        <div className="card stack">
          <h2>هتدفع إزاي؟</h2>
          {payments.methods.length === 0 ? (
            <div className="error">الدفع مش متاح دلوقتي. جرّب كمان شوية.</div>
          ) : (
            payments.methods.map((m) => (
              <label
                key={m.method}
                className={`choice ${method === m.method ? 'on' : ''}`}
              >
                <input
                  type="radio"
                  name="method"
                  checked={method === m.method}
                  onChange={() => setMethod(m.method)}
                />
                <span>{METHOD_AR[m.method] ?? m.method}</span>
              </label>
            ))
          )}
          <div className="muted small">
            هتحوّل المبلغ بعد ما تأكّد الطلب، وقدامك{' '}
            {hoursAr(payments.hold_hours)}. الطلب بيتجهز بعد ما نتأكد من
            التحويل.
          </div>
        </div>
      </div>

      <div className="card stack" style={{ position: 'sticky', top: 74 }}>
        <h2>ملخص الطلب</h2>
        {viaLink ? (
          <div className="note">السعر ده بخصم اللينك اللي فتحته.</div>
        ) : null}
        {!governorateId ? (
          <div className="muted small">اختار المحافظة عشان نحسب الشحن.</div>
        ) : null}
        {quoteError ? <div className="error">{quoteError}</div> : null}
        {quote ? (
          <table className="totals">
            <tbody>
              <tr>
                <td>المنتجات</td>
                <td className="num">{egp(quote.list_total_egp)}</td>
              </tr>
              {Number(quote.discount_egp) > 0 ? (
                <tr>
                  <td>الخصم</td>
                  <td className="num">− {egp(quote.discount_egp)}</td>
                </tr>
              ) : null}
              <tr>
                <td>الشحن ({quote.governorate_ar})</td>
                <td className="num">{egp(quote.shipping_egp)}</td>
              </tr>
              <tr>
                <td>رسوم الخدمة</td>
                <td className="num">{egp(quote.service_fee_egp)}</td>
              </tr>
              <tr className="total">
                <td>الإجمالي</td>
                <td className="num">{egp(quote.total_egp)}</td>
              </tr>
            </tbody>
          </table>
        ) : null}
        {quote?.delivery_days_min ? (
          <div className="muted small">
            التوصيل خلال <span className="num">{quote.delivery_days_min}</span>–
            <span className="num">{quote.delivery_days_max}</span> أيام من تأكيد
            الدفع.
          </div>
        ) : null}
        {error ? <div className="error">{error}</div> : null}
        <button
          type="button"
          className="btn"
          disabled={!canSubmit}
          onClick={placeOrder}
        >
          {busy
            ? 'لحظة…'
            : quote
              ? `أكّد الطلب · ${egp(quote.total_egp)}`
              : 'أكّد الطلب'}
        </button>
      </div>
    </div>
  );
}
