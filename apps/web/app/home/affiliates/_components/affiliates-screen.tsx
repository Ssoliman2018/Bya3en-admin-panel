'use client';

import { useState, useTransition } from 'react';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

import {
  AlertTriangle,
  Ban,
  Check,
  Flag,
  Link2,
  ShieldAlert,
  UserPlus,
  Wallet,
} from 'lucide-react';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { toast } from '@kit/ui/sonner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';

import pathsConfig from '~/config/paths.config';

import { AdminPageHeader } from '../../_components/admin-page-header';
import {
  ORDER_STATUS_AR,
  ORDER_STATUS_TONE,
  type OrderStatus,
} from '../../orders/_lib/orders.constants';
import {
  AFFILIATE_STATUS_AR,
  AFFILIATE_STATUS_TONE,
  TIER_AR,
  WITHDRAWAL_METHOD_AR,
  WITHDRAWAL_STATUS_AR,
  WITHDRAWAL_STATUS_TONE,
  type AffiliateFilter,
} from '../_lib/affiliates.constants';
import {
  payWithdrawalAction,
  rejectWithdrawalAction,
  reviewAffiliateOrderAction,
} from '../_lib/server/affiliates.actions';
import type {
  AffiliateRow,
  HeldOrderRow,
  WithdrawalPermissions,
  WithdrawalRow,
} from '../_lib/server/affiliates.loader';
import { AffiliateDetailDrawer } from './affiliate-detail-drawer';

function fmt(n: number) {
  return Math.round(n).toLocaleString('en-EG');
}

const TABS: Array<{ id: AffiliateFilter; label: string; hot?: boolean }> = [
  { id: 'all', label: 'الكل' },
  { id: 'pending', label: 'طلبات تسجيل', hot: true },
  { id: 'flagged', label: 'مؤشرات احتيال', hot: true },
  { id: 'review', label: 'طلبات مشبوهة', hot: true },
  { id: 'suspended', label: 'موقوفين' },
  { id: 'wd', label: 'طلبات السحب', hot: true },
];

export function AffiliatesScreen({
  filter,
  affiliates,
  withdrawals,
  held,
  permissions,
  counts,
}: {
  filter: AffiliateFilter;
  affiliates: AffiliateRow[];
  withdrawals: WithdrawalRow[];
  held: HeldOrderRow[];
  permissions: WithdrawalPermissions;
  counts: Record<AffiliateFilter, number> & { active: number };
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<AffiliateRow | null>(null);
  const [pending, startTransition] = useTransition();

  const tabHref = (id: AffiliateFilter) => {
    if (id === 'all') return pathsConfig.app.affiliates;
    return `${pathsConfig.app.affiliates}?tab=${id}`;
  };

  // One open form per row: the transfer reference (pay) or the reason (reject).
  const [form, setForm] = useState<{
    id: string;
    mode: 'pay' | 'reject';
    value: string;
  } | null>(null);

  // Fraud review: clear (note optional) or reject (reason the affiliate sees).
  const [review, setReview] = useState<{
    id: string;
    mode: 'clear' | 'reject';
    value: string;
  } | null>(null);

  function submitReview(h: HeldOrderRow) {
    if (!review || review.id !== h.order_id) return;
    const note = review.value.trim();
    startTransition(async () => {
      try {
        const res = await reviewAffiliateOrderAction({
          orderId: h.order_id,
          decision: review.mode,
          note: note || undefined,
        });
        toast.success(
          review.mode === 'clear'
            ? `عمولة ${h.order_code} هتكمّل عادي`
            : res.entry
              ? `العمولة اتلغت ورجعت لهامش بياعين · قيد ${res.entry}`
              : 'العمولة اتلغت',
        );
        setReview(null);
        router.refresh();
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'فشل حفظ المراجعة',
        );
      }
    });
  }

  function submitWithdrawal(w: WithdrawalRow) {
    if (!form || form.id !== w.id) return;
    const value = form.value.trim();
    startTransition(async () => {
      try {
        if (form.mode === 'pay') {
          const res = await payWithdrawalAction({
            withdrawalId: w.id,
            reference: value,
          });
          toast.success(
            res.entry
              ? `اتسجّل التحويل ${w.code} · قيد ${res.entry}`
              : `اتقفل ${w.code} (طلب تجريبي، من غير قيد)`,
          );
        } else {
          await rejectWithdrawalAction({ withdrawalId: w.id, reason: value });
          toast.success('اترفض الطلب والمبلغ رجع لرصيد البيّاع');
        }
        setForm(null);
        router.refresh();
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'فشل تحديث طلب السحب',
        );
      }
    });
  }

  return (
    <div className="space-y-4">
      <AdminPageHeader
        title="البيّاعين"
        description="بيروّجوا منتجات بلينكات · مالهمش وصول لمخزون التجار ولا لبيانات العملاء"
        searchPlaceholder="دور على كود بيّاع أو اسم..."
        stats={[
          {
            label: 'كل البيّاعين',
            value: counts.all,
            icon: <Link2 className="size-3.5" />,
            hint: `${counts.active} نشط`,
          },
          {
            label: 'طلبات تسجيل',
            value: counts.pending,
            icon: <UserPlus className="size-3.5" />,
          },
          {
            label: 'مؤشرات احتيال',
            value: counts.flagged,
            icon: <Flag className="size-3.5" />,
            hint: `${counts.review} طلب مشبوه`,
          },
          {
            label: 'سحوبات معلّقة',
            value: counts.wd,
            icon: <Wallet className="size-3.5" />,
          },
        ]}
      />

      <div className="by-list-tools">
        <nav className="by-wtabs" aria-label="فلاتر البيّاعين">
          {TABS.map((tab) => {
            const count = counts[tab.id];
            const on = filter === tab.id;
            return (
              <Link
                key={tab.id}
                href={tabHref(tab.id)}
                className={on ? 'on' : undefined}
              >
                {tab.label}
                <span className={`ct ${tab.hot && count > 0 ? 'hot' : ''}`}>
                  {count}
                </span>
              </Link>
            );
          })}
        </nav>
      </div>

      {filter === 'review' ? (
        <>
          <div className="by-note">
            الطلبات دي جت من لينك بيّاع، وفيها علامة إن البيّاع ممكن يكون هو اللي
            بيشتري: نفس الرقم، أو نفس العنوان، أو نفس الجهاز، أو نفس العميل
            بيطلب كتير. الطلب نفسه بيمشي عادي، بس العمولة مش بتبقى متاحة للسحب
            لحد ما تقرّري. العلامات دي للمراجعة، مش حكم نهائي.
            {!permissions.canReview ? <> مسموحلك تشوفي بس.</> : null}
          </div>
          {held.length === 0 ? (
            <div className="border-border rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
              مفيش طلبات مشبوهة دلوقتي.
            </div>
          ) : (
            <div className="border-border overflow-hidden rounded-xl border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-[#F8F7FC] hover:bg-[#F8F7FC]">
                    <TableHead className="text-right font-bold">
                      الطلب
                    </TableHead>
                    <TableHead className="text-right font-bold">
                      البيّاع
                    </TableHead>
                    <TableHead className="text-right font-bold">
                      المنتجات
                    </TableHead>
                    <TableHead className="text-right font-bold">
                      العمولة
                    </TableHead>
                    <TableHead className="text-right font-bold">
                      ليه مشبوه
                    </TableHead>
                    <TableHead className="text-right font-bold" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {held.map((h) => (
                    <TableRow key={h.order_id}>
                      <TableCell>
                        <Link
                          href={`${pathsConfig.app.orders}?q=${encodeURIComponent(h.order_code)}`}
                          className="num text-[13px] font-bold underline-offset-2 hover:underline"
                          data-numeric
                        >
                          {h.order_code}
                        </Link>
                        <div className="mt-1 flex flex-wrap items-center gap-1">
                          <span
                            className={`by-st ${ORDER_STATUS_TONE[h.order_status as OrderStatus] ?? 'violet'}`}
                          >
                            {ORDER_STATUS_AR[h.order_status as OrderStatus] ??
                              h.order_status}
                          </span>
                        </div>
                        <div
                          className="text-muted-foreground mt-1 text-[11px]"
                          data-numeric
                        >
                          {fmt(h.total_egp)} ج ·{' '}
                          {new Date(h.created_at).toLocaleDateString('ar-EG')}
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="text-[13px] font-semibold">
                          {h.affiliate.name}
                        </div>
                        <div
                          className="text-muted-foreground num text-[11.5px]"
                          data-numeric
                        >
                          {h.affiliate.code}
                        </div>
                      </TableCell>
                      <TableCell className="max-w-[220px] text-[12.5px]">
                        {h.products.join('، ')}
                      </TableCell>
                      <TableCell className="font-bold" data-numeric>
                        {fmt(h.commission_egp)}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-col gap-1">
                          {h.reasons.map((r) => (
                            <span
                              key={r}
                              className="by-st red h-auto w-fit max-w-[260px] py-1 whitespace-normal"
                            >
                              <ShieldAlert className="size-3 shrink-0" />
                              {r}
                            </span>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell>
                        {!permissions.canReview ? null : review?.id ===
                          h.order_id ? (
                          <div className="flex min-w-[240px] flex-col gap-1.5">
                            <Input
                              autoFocus
                              className="h-8 text-[12.5px]"
                              placeholder={
                                review.mode === 'clear'
                                  ? 'ملاحظة (اختياري)'
                                  : 'سبب الإلغاء (البيّاع هيشوفه)'
                              }
                              value={review.value}
                              maxLength={300}
                              onChange={(e) =>
                                setReview({ ...review, value: e.target.value })
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') submitReview(h);
                              }}
                            />
                            <div className="flex gap-1.5">
                              <Button
                                size="sm"
                                className="h-8 rounded-lg text-[12px] font-bold"
                                disabled={
                                  pending ||
                                  (review.mode === 'reject' &&
                                    review.value.trim().length < 5)
                                }
                                onClick={() => submitReview(h)}
                              >
                                {review.mode === 'clear'
                                  ? 'تمام، كمّلي'
                                  : 'الغي العمولة'}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-8 rounded-lg text-[12px]"
                                disabled={pending}
                                onClick={() => setReview(null)}
                              >
                                رجوع
                              </Button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-wrap gap-1.5">
                            <Button
                              size="sm"
                              className="h-8 rounded-lg text-[12px] font-bold"
                              disabled={pending}
                              onClick={() =>
                                setReview({
                                  id: h.order_id,
                                  mode: 'clear',
                                  value: '',
                                })
                              }
                            >
                              <Check className="size-3.5" />
                              سليم
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-8 rounded-lg border-[#F3A9A3] text-[12px] font-bold text-[#B3261E]"
                              disabled={pending}
                              onClick={() =>
                                setReview({
                                  id: h.order_id,
                                  mode: 'reject',
                                  value: '',
                                })
                              }
                            >
                              الغي العمولة
                            </Button>
                          </div>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </>
      ) : filter === 'wd' ? (
        <>
          <div className="by-note">
            حوّلي المبلغ على حساب البيّاع الأول، وبعدين اكتبي رقم التحويل هنا عشان
            يتسجّل في الدفاتر. الموافقة للسوبر أدمن بس.
            {!permissions.canPay ? <> مسموحلك ترفضي بس.</> : null} الطلبات
            المكتوب عليها «تجريبي» من بيانات النموذج ومش بتدخل الدفاتر.
          </div>
          {withdrawals.length === 0 ? (
            <div className="border-border rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
              مفيش طلبات سحب.
            </div>
          ) : (
            <div className="border-border overflow-hidden rounded-xl border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-[#F8F7FC] hover:bg-[#F8F7FC]">
                    <TableHead className="text-right font-bold">
                      الطلب
                    </TableHead>
                    <TableHead className="text-right font-bold">
                      البيّاع
                    </TableHead>
                    <TableHead className="text-right font-bold">
                      المبلغ
                    </TableHead>
                    <TableHead className="text-right font-bold">
                      الطريقة
                    </TableHead>
                    <TableHead className="text-right font-bold">
                      التاريخ
                    </TableHead>
                    <TableHead className="text-right font-bold">
                      تنبيه
                    </TableHead>
                    <TableHead className="text-right font-bold">
                      الحالة
                    </TableHead>
                    <TableHead className="text-right font-bold" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {withdrawals.map((w) => (
                    <TableRow key={w.id}>
                      <TableCell>
                        <b className="num text-[13px]" data-numeric>
                          {w.code}
                        </b>
                        {!w.from_app ? (
                          <div className="text-muted-foreground text-[11px]">
                            تجريبي
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <div className="text-[13px] font-semibold">
                          {w.affiliates?.name ?? '—'}
                        </div>
                        <div
                          className="text-muted-foreground num text-[11.5px]"
                          data-numeric
                        >
                          {w.affiliates?.code}
                        </div>
                      </TableCell>
                      <TableCell className="font-bold" data-numeric>
                        {fmt(w.amount_egp)}
                      </TableCell>
                      <TableCell>
                        <div className="text-[12.5px]">
                          {WITHDRAWAL_METHOD_AR[w.method] ?? w.method}
                        </div>
                        <div
                          className="text-muted-foreground num text-[11px]"
                          data-numeric
                        >
                          <bdi>
                            {permissions.canPay && w.status === 'pending'
                              ? (w.payout_account ?? w.account_masked)
                              : w.account_masked}
                          </bdi>
                        </div>
                      </TableCell>
                      <TableCell className="text-[12.5px]" data-numeric>
                        {new Date(w.requested_at).toLocaleDateString('ar-EG')}
                      </TableCell>
                      <TableCell>
                        {w.risk_flag ? (
                          <span className="by-st red">
                            <AlertTriangle className="size-3" />
                            مراجعة احتيال
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell>
                        <span
                          className={`by-st ${WITHDRAWAL_STATUS_TONE[w.status] ?? 'violet'}`}
                        >
                          {WITHDRAWAL_STATUS_AR[w.status] ?? w.status}
                        </span>
                        {w.status === 'withdrawn' && w.reference ? (
                          <div
                            className="text-muted-foreground num mt-1 text-[11px]"
                            data-numeric
                          >
                            رقم التحويل <bdi>{w.reference}</bdi>
                          </div>
                        ) : null}
                        {w.status === 'cancelled' && w.rejection_reason ? (
                          <div className="text-muted-foreground mt-1 max-w-[220px] text-[11px]">
                            {w.rejection_reason}
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        {w.status === 'pending' && form?.id === w.id ? (
                          <div className="flex min-w-[240px] flex-col gap-1.5">
                            <Input
                              autoFocus
                              dir={form.mode === 'pay' ? 'ltr' : 'rtl'}
                              className="h-8 text-[12.5px]"
                              placeholder={
                                form.mode === 'pay'
                                  ? 'رقم التحويل'
                                  : 'سبب الرفض (البيّاع هيشوفه)'
                              }
                              value={form.value}
                              maxLength={form.mode === 'pay' ? 60 : 300}
                              onChange={(e) =>
                                setForm({ ...form, value: e.target.value })
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') submitWithdrawal(w);
                              }}
                            />
                            <div className="flex gap-1.5">
                              <Button
                                size="sm"
                                className="h-8 rounded-lg text-[12px] font-bold"
                                disabled={
                                  pending ||
                                  form.value.trim().length <
                                    (form.mode === 'pay' ? 3 : 5)
                                }
                                onClick={() => submitWithdrawal(w)}
                              >
                                {form.mode === 'pay' ? 'اتحوّل' : 'ارفض'}
                              </Button>
                              <Button
                                size="sm"
                                variant="ghost"
                                className="h-8 rounded-lg text-[12px]"
                                disabled={pending}
                                onClick={() => setForm(null)}
                              >
                                رجوع
                              </Button>
                            </div>
                          </div>
                        ) : w.status === 'pending' ? (
                          <div className="flex flex-wrap gap-1.5">
                            {permissions.canPay ? (
                              <Button
                                size="sm"
                                className="h-8 rounded-lg text-[12px] font-bold"
                                disabled={pending}
                                onClick={() =>
                                  setForm({ id: w.id, mode: 'pay', value: '' })
                                }
                              >
                                <Check className="size-3.5" />
                                سجّلي التحويل
                              </Button>
                            ) : null}
                            {permissions.canReject ? (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 rounded-lg border-[#F3A9A3] text-[12px] font-bold text-[#B3261E]"
                                disabled={pending}
                                onClick={() =>
                                  setForm({
                                    id: w.id,
                                    mode: 'reject',
                                    value: '',
                                  })
                                }
                              >
                                ارفض
                              </Button>
                            ) : null}
                          </div>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="by-note">
            أرقام البيّاعين اللي عندهم حساب في التطبيق محسوبة من اللينكات
            والطلبات الحقيقية: الضغطات من غير المكررة ولا ضغطات البيّاع نفسه،
            والأرباح بعد المرتجعات. الصفوف المكتوب عليها «تجريبي» بيانات نموذج.
          </div>
          {affiliates.length === 0 ? (
            <div className="border-border rounded-xl border border-dashed p-10 text-center text-sm text-muted-foreground">
              مفيش بيّاعين في الفلتر ده.
            </div>
          ) : (
            <div className="border-border overflow-hidden rounded-xl border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-[#F8F7FC] hover:bg-[#F8F7FC]">
                    <TableHead className="text-right font-bold">
                      البيّاع
                    </TableHead>
                    <TableHead className="text-right font-bold">
                      العضوية
                    </TableHead>
                    <TableHead className="text-right font-bold">
                      ضغطات 30 يوم
                    </TableHead>
                    <TableHead className="text-right font-bold">
                      طلبات
                    </TableHead>
                    <TableHead className="text-right font-bold">
                      تحويل
                    </TableHead>
                    <TableHead className="text-right font-bold">
                      إجمالي الأرباح
                    </TableHead>
                    <TableHead className="text-right font-bold">معلّق</TableHead>
                    <TableHead className="text-right font-bold">
                      مؤشرات
                    </TableHead>
                    <TableHead className="text-right font-bold">
                      الحالة
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {affiliates.map((a) => {
                    const conversion =
                      a.conversion_pct == null
                        ? '—'
                        : a.conversion_pct.toFixed(1);

                    return (
                      <TableRow
                        key={a.id}
                        className="cursor-pointer"
                        onClick={() => setSelected(a)}
                      >
                        <TableCell>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <b className="text-[13px]">{a.name}</b>
                            {!a.has_account ? (
                              <span className="text-muted-foreground text-[11px]">
                                تجريبي
                              </span>
                            ) : null}
                            {a.held_orders > 0 ? (
                              <span className="by-st red">
                                {a.held_orders} للمراجعة
                              </span>
                            ) : null}
                          </div>
                          <div
                            className="text-muted-foreground num text-[11.5px]"
                            data-numeric
                          >
                            {a.code}
                          </div>
                        </TableCell>
                        <TableCell>
                          <span className="by-st violet">
                            {TIER_AR[a.membership_tier] ?? a.membership_tier}
                          </span>
                        </TableCell>
                        <TableCell data-numeric>{fmt(a.clicks_30d)}</TableCell>
                        <TableCell data-numeric>{a.orders_count}</TableCell>
                        <TableCell data-numeric>
                          {conversion === '—' ? '—' : `${conversion}%`}
                        </TableCell>
                        <TableCell className="font-semibold" data-numeric>
                          {fmt(a.earnings_egp)}
                        </TableCell>
                        <TableCell data-numeric>{fmt(a.pending_egp)}</TableCell>
                        <TableCell>
                          {a.flags.length > 0 ? (
                            <span className="by-st red">
                              <Flag className="size-3" />
                              {a.flags.length} مؤشر
                            </span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell>
                          <span
                            className={`by-st ${AFFILIATE_STATUS_TONE[a.status]}`}
                          >
                            {a.status === 'suspended' ? (
                              <Ban className="size-3" />
                            ) : null}
                            {AFFILIATE_STATUS_AR[a.status]}
                          </span>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </>
      )}

      <AffiliateDetailDrawer
        affiliate={selected}
        open={Boolean(selected)}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
        onChanged={() => router.refresh()}
      />
    </div>
  );
}
