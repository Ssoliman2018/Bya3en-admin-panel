import { notFound } from 'next/navigation';
import { connection } from 'next/server';

import { loadOrder } from '../../_lib/server/orders.loader';
import { PrintButton } from './print-button';

export const metadata = { title: 'بوليصة الشحن' };

/*
 * One A5 sheet per order, stuck on the package. It only prints for paid
 * orders that have not been delivered: there is never cash to collect.
 */

const PRINT_CSS = `
  .by-waybill-overlay { position: fixed; inset: 0; z-index: 60; overflow: auto; background: #F4F3FA; padding: 24px; }
  .by-waybill { max-width: 148mm; margin: 0 auto; background: #fff; color: #0B0F2E; border: 1px solid #E2E0EE; border-radius: 12px; padding: 18px 20px; font-size: 13px; line-height: 1.6; }
  .by-waybill h2 { font-size: 12px; font-weight: 800; color: #5B5F7E; margin: 0 0 4px; }
  .by-waybill section { border-top: 1px dashed #C9C6DC; padding-top: 10px; margin-top: 10px; }
  .by-waybill .big { font-size: 26px; font-weight: 900; letter-spacing: 1px; }
  .by-waybill .paid { border: 2px solid #0B0F2E; border-radius: 8px; padding: 6px 10px; font-weight: 900; text-align: center; font-size: 15px; }
  .by-waybill table { width: 100%; border-collapse: collapse; }
  .by-waybill td { padding: 3px 0; border-bottom: 1px solid #F0EEF8; vertical-align: top; }
  @page { size: A5; margin: 8mm; }
  @media print {
    body * { visibility: hidden !important; }
    .by-waybill-overlay, .by-waybill-overlay * { visibility: visible !important; }
    .by-waybill-overlay { position: absolute; inset: 0; padding: 0; background: #fff; overflow: visible; }
    .by-waybill { border: 0; border-radius: 0; max-width: none; padding: 0; }
    .by-no-print { display: none !important; }
  }
`;

export default async function WaybillPage({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  await connection();
  const { orderId } = await params;
  const order = await loadOrder(orderId);

  if (!order) {
    notFound();
  }

  const printable =
    order.payment_status === 'paid' &&
    ['confirmed', 'processing', 'shipped'].includes(order.status);
  const a = order.shipping_address ?? {};
  const pieces = order.order_items.reduce((sum, item) => sum + item.qty, 0);

  return (
    <div className="by-waybill-overlay" dir="rtl">
      <style>{PRINT_CSS}</style>

      {!printable ? (
        <div className="by-waybill">
          <p>
            البوليصة بتتطبع للطلبات المدفوعة اللي لسه ما اتسلّمتش بس. الطلب{' '}
            <b data-numeric>{order.code}</b> حالته دلوقتي مش كده.
          </p>
        </div>
      ) : (
        <div className="by-waybill">
          <div className="by-no-print mb-3 flex justify-end">
            <PrintButton />
          </div>

          <div className="flex items-start justify-between gap-4">
            <div>
              <div className="text-[18px] font-black">بياعين</div>
              <div className="text-[11px] text-[#5B5F7E]">بوليصة الشحن</div>
            </div>
            <div className="text-left">
              <div className="big" data-numeric dir="ltr">
                {order.code}
              </div>
              <div className="text-[11px] text-[#5B5F7E]" data-numeric>
                {new Date(order.created_at).toLocaleDateString('ar-EG')}
              </div>
            </div>
          </div>

          <section>
            <div className="paid">مدفوع مقدّماً · ما تحصّلش أي فلوس من العميل</div>
          </section>

          <section>
            <h2>المستلم</h2>
            <div className="text-[16px] font-extrabold">{a.recipient_name}</div>
            <div className="text-[16px] font-extrabold" data-numeric dir="ltr">
              {a.phone}
            </div>
            <div className="mt-1 text-[14px] font-bold">{a.governorate_ar}</div>
            <div>
              {[
                a.area,
                a.street,
                a.building && `عمارة ${a.building}`,
                a.floor && `دور ${a.floor}`,
                a.apartment && `شقة ${a.apartment}`,
              ]
                .filter(Boolean)
                .join('، ')}
            </div>
            {a.landmark ? <div>علامة مميزة: {a.landmark}</div> : null}
            {order.notes ? <div>ملاحظة: {order.notes}</div> : null}
          </section>

          <section className="grid grid-cols-3 gap-2">
            <div>
              <h2>عدد القطع</h2>
              <div className="font-bold" data-numeric>
                {pieces}
              </div>
            </div>
            <div>
              <h2>الوزن المحسوب</h2>
              <div className="font-bold" data-numeric>
                {order.charged_weight_kg ?? '—'} كجم
              </div>
            </div>
            <div>
              <h2>شركة الشحن</h2>
              <div className="font-bold" data-numeric>
                {order.courier_name
                  ? `${order.courier_name} · ${order.tracking_number}`
                  : '—'}
              </div>
            </div>
          </section>

          <section>
            <h2>المحتوى</h2>
            <table>
              <tbody>
                {order.order_items.map((item) => (
                  <tr key={item.id}>
                    <td>
                      {item.product_name_ar}
                      {item.options_ar ? (
                        <b className="block text-[12px]">{item.options_ar}</b>
                      ) : null}
                    </td>
                    <td className="w-20 text-[11px] text-[#5B5F7E]">
                      {item.merchants?.store_name ?? 'بياعين'}
                    </td>
                    <td className="w-10 text-left font-bold" data-numeric>
                      × {item.qty}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </div>
      )}
    </div>
  );
}
