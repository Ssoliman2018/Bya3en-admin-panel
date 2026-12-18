import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';

import { METHOD_AR, orderStage } from '~/lib/errors';
import { egp } from '~/lib/format';
import { getSupabase } from '~/lib/supabase-server';

import { PayForm } from './pay-form';

export const metadata: Metadata = { title: 'طلبك', robots: { index: false } };

export default async function OrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await getSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect(`/auth?next=${encodeURIComponent(`/orders/${id}`)}`);

  const [{ data: order }, { data: pay }] = await Promise.all([
    supabase
      .from('orders')
      .select(
        'id, code, status, payment_status, payment_method, payment_due_at, payment_reference, list_total_egp, discount_egp, subtotal_egp, shipping_fee_egp, service_fee_egp, total_egp, governorate, created_at, order_items(id, product_name_ar, options_ar, qty, unit_price_egp, line_total_egp)',
      )
      .eq('id', id)
      .eq('customer_id', user.id)
      .maybeSingle(),
    supabase.rpc('payment_options'),
  ]);
  if (!order) notFound();

  const stage = orderStage(order.status, order.payment_status);
  const options = (pay ?? { methods: [] }) as {
    methods: Array<{ method: string; pay_to: string }>;
  };
  const payTo =
    options.methods.find((m) => m.method === order.payment_method)?.pay_to ??
    null;
  const awaiting =
    order.status !== 'cancelled' && order.payment_status === 'awaiting';
  const due = order.payment_due_at ? new Date(order.payment_due_at) : null;

  return (
    <div className="checkout">
      <div className="stack">
        <div className="card">
          <div className="muted small">
            طلب <b className="num">{order.code}</b>
          </div>
          <h1 style={{ marginTop: 4 }}>
            {awaiting ? 'الطلب اتسجّل · فاضل التحويل' : 'حالة طلبك'}
          </h1>
          <span className={`pill ${stage.tone}`}>{stage.label}</span>
        </div>

        {awaiting ? (
          <div className="card stack">
            <h2>
              حوّل {egp(order.total_egp)} على{' '}
              {METHOD_AR[order.payment_method] ?? order.payment_method}
            </h2>
            {payTo ? (
              <div className="pay-to num">{payTo}</div>
            ) : (
              <div className="error">الدفع مش متاح دلوقتي.</div>
            )}
            {due ? (
              <div className="muted small">
                قبل{' '}
                <span className="num">
                  {due.toLocaleString('ar-EG', {
                    hour: 'numeric',
                    minute: '2-digit',
                    day: 'numeric',
                    month: 'long',
                  })}
                </span>
                ، وإلا الطلب بيتلغي لوحده.
              </div>
            ) : null}
            <PayForm orderId={order.id} />
          </div>
        ) : null}

        {order.payment_status === 'submitted' ? (
          <div className="note">
            استلمنا رقم العملية{' '}
            <b className="num" dir="ltr">
              {order.payment_reference}
            </b>
            . بنراجع التحويل وهنأكد طلبك.
          </div>
        ) : null}

        <div className="card">
          <h2>المنتجات</h2>
          {(order.order_items ?? []).map((i) => (
            <div
              key={i.id}
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                gap: 10,
                padding: '6px 0',
              }}
            >
              <span>
                {i.product_name_ar}
                <span className="muted small">
                  {i.options_ar ? ` · ${i.options_ar}` : ''} ·{' '}
                  <span className="num">{i.qty}</span>×
                </span>
              </span>
              <span className="num">{egp(i.line_total_egp)}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="card stack">
        <h2>الحساب</h2>
        <table className="totals">
          <tbody>
            <tr>
              <td>المنتجات</td>
              <td className="num">{egp(order.list_total_egp)}</td>
            </tr>
            {Number(order.discount_egp) > 0 ? (
              <tr>
                <td>الخصم</td>
                <td className="num">− {egp(order.discount_egp)}</td>
              </tr>
            ) : null}
            <tr>
              <td>الشحن ({order.governorate})</td>
              <td className="num">{egp(order.shipping_fee_egp)}</td>
            </tr>
            <tr>
              <td>رسوم الخدمة</td>
              <td className="num">{egp(order.service_fee_egp)}</td>
            </tr>
            <tr className="total">
              <td>الإجمالي</td>
              <td className="num">{egp(order.total_egp)}</td>
            </tr>
          </tbody>
        </table>
        <div className="muted small">
          تابع طلبك ومرتجعاتك من تطبيق بيّاعين بنفس الحساب.
        </div>
      </div>
    </div>
  );
}
