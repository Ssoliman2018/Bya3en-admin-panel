'use client';

import { useState, useTransition } from 'react';

import { ExternalLink, FileText } from 'lucide-react';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { toast } from '@kit/ui/sonner';

import { reviewMerchantDocumentAction } from '../_lib/server/merchants.actions';
import type { MerchantDocumentRow } from '../_lib/server/merchants.loader';

const STATUS: Record<MerchantDocumentRow['status'], [string, string]> = {
  missing: ['لسه ما اترفعش', 'violet'],
  pending: ['مستني مراجعة', 'amber'],
  approved: ['اتوافق عليه', 'green'],
  rejected: ['مرفوض', 'red'],
};

function DocumentRow({
  merchantId,
  doc,
  canEdit,
}: {
  merchantId: string;
  doc: MerchantDocumentRow;
  canEdit: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [label, tone] = STATUS[doc.status];

  function review(approve: boolean) {
    if (!doc.id) return;
    const id = doc.id;
    startTransition(async () => {
      try {
        await reviewMerchantDocumentAction({
          merchantId,
          documentId: id,
          approve,
          reason: approve ? undefined : reason,
        });
        toast.success(approve ? 'اتوافق على المستند' : 'اترفض المستند');
        setRejecting(false);
        setReason('');
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'فشل');
      }
    });
  }

  return (
    <li className="space-y-2 rounded-xl border border-[#E2E0EE] p-3">
      <div className="flex flex-wrap items-center gap-2">
        <FileText className="text-muted-foreground size-4" />
        <span className="font-semibold">{doc.name}</span>
        {doc.due === 'signup' ? (
          <span className="text-muted-foreground text-xs">
            · مطلوب قبل التفعيل
          </span>
        ) : null}
        <span className={`by-st ${tone} ms-auto`}>{label}</span>
      </div>
      {doc.fileName ? (
        <div className="text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span>{doc.fileName}</span>
          {doc.uploadedAt ? (
            <span data-numeric>
              اترفع {new Date(doc.uploadedAt).toLocaleDateString('ar-EG')}
            </span>
          ) : null}
          {doc.reviewedByName && doc.status !== 'pending' ? (
            <span>راجعه {doc.reviewedByName}</span>
          ) : null}
          {doc.url ? (
            <a
              href={doc.url}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary inline-flex items-center gap-1 font-semibold"
            >
              <ExternalLink className="size-3.5" />
              {doc.isPdf ? 'افتحي الـ PDF' : 'افتحي الصورة'}
            </a>
          ) : null}
        </div>
      ) : null}
      {doc.status === 'rejected' && doc.rejectReason ? (
        <div className="text-xs font-medium text-[#B3261E]">
          سبب الرفض: {doc.rejectReason}
        </div>
      ) : null}
      {canEdit && doc.status === 'pending' ? (
        rejecting ? (
          <div className="flex flex-wrap items-center gap-2">
            <Input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="سبب الرفض، مثلاً: الصورة مش واضحة"
              maxLength={300}
              className="h-8 min-w-56 flex-1"
            />
            <Button
              size="sm"
              variant="destructive"
              disabled={pending || !reason.trim()}
              onClick={() => review(false)}
            >
              ارفضي
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() => setRejecting(false)}
            >
              رجوع
            </Button>
          </div>
        ) : (
          <div className="flex gap-2">
            <Button size="sm" disabled={pending} onClick={() => review(true)}>
              موافقة
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() => setRejecting(true)}
            >
              رفض
            </Button>
          </div>
        )
      ) : null}
    </li>
  );
}

export function MerchantDocuments({
  merchantId,
  docs,
  dueAt,
  overdue,
  canEdit,
}: {
  merchantId: string;
  docs: MerchantDocumentRow[];
  dueAt: string | null;
  overdue: boolean;
  canEdit: boolean;
}) {
  return (
    <div className="by-card space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-[15px] font-bold">المستندات</h2>
        {dueAt ? (
          <span
            className={`text-xs font-semibold ${overdue ? 'text-[#B3261E]' : 'text-muted-foreground'}`}
            data-numeric
          >
            {overdue
              ? 'المهلة خلصت · المنتجات مستخبية والتسوية متوقفة'
              : `آخر ميعاد: ${new Date(dueAt).toLocaleDateString('ar-EG')}`}
          </span>
        ) : null}
      </div>
      {docs.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          تاجر قديم من قبل رفع المستندات.
        </p>
      ) : (
        <ul className="space-y-2">
          {docs.map((d) => (
            <DocumentRow
              key={d.kind}
              merchantId={merchantId}
              doc={d}
              canEdit={canEdit}
            />
          ))}
        </ul>
      )}
      <p className="text-muted-foreground text-xs">
        الروابط بتشتغل 10 دقايق بس. المستندات خاصة، ما تتبعتش برّه الفريق.
      </p>
    </div>
  );
}
