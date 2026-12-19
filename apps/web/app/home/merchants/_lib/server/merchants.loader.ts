import 'server-only';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

type MerchantStatus = 'pending' | 'active' | 'suspended' | 'rejected';

export async function loadMerchants(status?: string) {
  const client = getSupabaseServerClient();

  let query = client
    .from('merchants')
    .select(
      'id, store_name, legal_name, contact_name, phone, email, city, governorate, marketplace_fee_pct, status, category_id, created_at, categories(name_ar)',
    )
    .order('created_at', { ascending: false });

  if (
    status &&
    status !== 'all' &&
    ['pending', 'active', 'suspended', 'rejected'].includes(status)
  ) {
    query = query.eq('status', status as MerchantStatus);
  }

  const { data, error } = await query;

  if (error) {
    throw error;
  }

  return (data ?? []).map((row) => ({
    ...row,
    categories: Array.isArray(row.categories)
      ? (row.categories[0] ?? null)
      : row.categories,
  }));
}

export async function loadMerchantCounts() {
  const client = getSupabaseServerClient();
  const { data, error } = await client.from('merchants').select('status');

  if (error) {
    throw error;
  }

  const rows = data ?? [];
  return {
    all: rows.length,
    pending: rows.filter((r) => r.status === 'pending').length,
    active: rows.filter((r) => r.status === 'active').length,
    suspended: rows.filter((r) => r.status === 'suspended').length,
    rejected: rows.filter((r) => r.status === 'rejected').length,
  };
}

export async function loadMerchant(merchantId: string) {
  const client = getSupabaseServerClient();

  const { data, error } = await client
    .from('merchants')
    .select(
      'id, store_name, legal_name, contact_name, phone, email, city, governorate, marketplace_fee_pct, status, category_id, rejection_reason, national_id_masked, tax_id_masked, cr_number, notes, created_at, reviewed_at, business_kind, payout_method, payout_account, payout_account_masked, docs_due_at, free_trial_no, free_trial_ends, categories(name_ar)',
    )
    .eq('id', merchantId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!data) {
    return null;
  }

  return {
    ...data,
    categories: Array.isArray(data.categories)
      ? (data.categories[0] ?? null)
      : data.categories,
  };
}

export type MerchantDocumentRow = {
  id: string | null;
  kind: string;
  name: string;
  due: string;
  status: 'missing' | 'pending' | 'approved' | 'rejected';
  fileName: string | null;
  rejectReason: string | null;
  uploadedAt: string | null;
  reviewedAt: string | null;
  reviewedByName: string | null;
  url: string | null;
  isPdf: boolean;
};

/** Every document this merchant needs, with a 10-minute link to each uploaded file. */
export async function loadMerchantDocuments(
  merchantId: string,
  businessKind: string | null,
): Promise<MerchantDocumentRow[]> {
  const client = getSupabaseServerClient();

  const [kindsRes, docsRes] = await Promise.all([
    client
      .from('merchant_document_kinds')
      .select('kind, name_ar, applies_to, due, sort_order')
      .eq('is_active', true)
      .order('sort_order'),
    client
      .from('merchant_documents')
      .select(
        'id, kind, path, file_name, status, reject_reason, uploaded_at, reviewed_at, reviewed_by_name',
      )
      .eq('merchant_id', merchantId),
  ]);
  if (kindsRes.error) throw kindsRes.error;
  if (docsRes.error) throw docsRes.error;

  const docs = docsRes.data ?? [];
  const signed = docs.length
    ? await client.storage.from('merchant_documents').createSignedUrls(
        docs.map((d) => d.path),
        600,
      )
    : { data: [], error: null };
  const urlOf = new Map(
    (signed.data ?? []).map((s) => [s.path, s.signedUrl] as const),
  );

  return (kindsRes.data ?? [])
    .filter(
      (k) =>
        k.applies_to === 'all' ||
        k.applies_to === businessKind ||
        docs.some((d) => d.kind === k.kind),
    )
    .map((k) => {
      const d = docs.find((x) => x.kind === k.kind);
      return {
        id: d?.id ?? null,
        kind: k.kind,
        name: k.name_ar,
        due: k.due,
        status: (d?.status ?? 'missing') as MerchantDocumentRow['status'],
        fileName: d?.file_name ?? null,
        rejectReason: d?.reject_reason ?? null,
        uploadedAt: d?.uploaded_at ?? null,
        reviewedAt: d?.reviewed_at ?? null,
        reviewedByName: d?.reviewed_by_name ?? null,
        url: d ? (urlOf.get(d.path) ?? null) : null,
        isPdf: d ? d.path.endsWith('.pdf') : false,
      };
    });
}
