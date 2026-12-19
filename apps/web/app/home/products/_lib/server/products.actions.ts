'use server';

import { revalidatePath } from 'next/cache';

import { enhanceAction } from '@kit/next/actions';
import type { Database } from '@kit/supabase/database';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { z } from 'zod';

import pathsConfig from '~/config/paths.config';

import {
  CreateBayya3eenProductSchema,
  DISCOUNT_OUT_OF_RANGE_MESSAGE,
  MISSING_SHIPPING_MESSAGE,
  UpdateBayya3eenProductSchema,
  UpdateProductDiscountSchema,
  UpdateProductShippingSchema,
} from '../schema/create-product.schema';

/** Turns database rule errors into messages the team can act on. */
function toActionError(error: { message: string }) {
  if (error.message.includes('missing_shipping_data')) {
    return new Error(MISSING_SHIPPING_MESSAGE);
  }

  if (error.message.includes('discount_out_of_range')) {
    return new Error(DISCOUNT_OUT_OF_RANGE_MESSAGE);
  }

  return new Error(error.message);
}

function shippingColumns(data: {
  weightKg?: number;
  lengthCm?: number;
  widthCm?: number;
  heightCm?: number;
  shippingType?: 'standard' | 'bulky';
}) {
  return {
    weight_kg: data.weightKg ?? null,
    length_cm: data.lengthCm ?? null,
    width_cm: data.widthCm ?? null,
    height_cm: data.heightCm ?? null,
    shipping_type: data.shippingType ?? null,
  };
}

function slugifyArabic(input: string) {
  return input
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^\p{L}\p{N}-]+/gu, '')
    .slice(0, 80);
}

async function resolveAuthUserId(
  client: ReturnType<typeof getSupabaseServerClient<Database>>,
) {
  const { data, error } = await client.auth.getUser();

  if (error || !data.user?.id) {
    return null;
  }

  return data.user.id;
}

export const createBayya3eenProductAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const authUserId = await resolveAuthUserId(client);

    const slugBase = slugifyArabic(data.nameAr) || `product-${Date.now()}`;
    const slug = `${slugBase}-${Math.floor(Math.random() * 900 + 100)}`;

    const { data: inserted, error } = await client
      .from('products')
      .insert({
        name_ar: data.nameAr,
        brand: data.brand || null,
        category_id: data.categoryId,
        owner_type: 'bayya3een',
        status: data.status,
        price_egp: data.priceEgp,
        compare_at_price_egp: data.compareAtPriceEgp ?? null,
        cost_egp: data.costEgp,
        stock: data.stock,
        commission_rate: data.commissionRate ?? null,
        description_ar: data.descriptionAr || null,
        slug,
        created_by: authUserId,
        updated_by: authUserId,
        is_hidden: false,
        ...shippingColumns(data),
      } as never)
      .select('id')
      .single();

    if (error) {
      throw toActionError(error);
    }

    revalidatePath(pathsConfig.app.products);
    revalidatePath(pathsConfig.app.home);

    return { success: true as const, productId: inserted.id };
  },
  {
    schema: CreateBayya3eenProductSchema,
  },
);

const UpdateProductStatusSchema = z.object({
  productId: z.string().uuid(),
  status: z.enum(['draft', 'under_review', 'live', 'rejected', 'hidden']),
  isHidden: z.boolean().optional(),
  rejectionReason: z.string().optional(),
});

export const updateProductStatusAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const authUserId = await resolveAuthUserId(client);

    const { error } = await client
      .from('products')
      .update({
        status: data.status,
        is_hidden: data.isHidden ?? data.status === 'hidden',
        rejection_reason:
          data.status === 'rejected' ? data.rejectionReason || null : null,
        updated_by: authUserId,
        updated_at: new Date().toISOString(),
      })
      .eq('id', data.productId);

    if (error) {
      throw toActionError(error);
    }

    revalidatePath(pathsConfig.app.products);
    revalidatePath(pathsConfig.app.home);
    revalidatePath(`/home/products/${data.productId}`);

    return { success: true };
  },
  {
    schema: UpdateProductStatusSchema,
  },
);

export const updateBayya3eenProductAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const authUserId = await resolveAuthUserId(client);

    const { data: existing, error: loadError } = await client
      .from('products')
      .select('id, owner_type')
      .eq('id', data.productId)
      .maybeSingle();

    if (loadError) {
      throw new Error(loadError.message);
    }

    if (!existing) {
      throw new Error('المنتج غير موجود');
    }

    if (existing.owner_type !== 'bayya3een') {
      throw new Error('تعديل السعر والتكلفة متاح لمنتجات بياعين فقط');
    }

    const { error } = await client
      .from('products')
      .update({
        name_ar: data.nameAr,
        brand: data.brand || null,
        category_id: data.categoryId,
        price_egp: data.priceEgp,
        compare_at_price_egp: data.compareAtPriceEgp ?? null,
        cost_egp: data.costEgp,
        stock: data.stock,
        commission_rate: data.commissionRate ?? null,
        description_ar: data.descriptionAr || null,
        status: data.status,
        is_hidden: data.status === 'hidden',
        updated_by: authUserId,
        updated_at: new Date().toISOString(),
        ...shippingColumns(data),
      } as never)
      .eq('id', data.productId);

    if (error) {
      throw toActionError(error);
    }

    revalidatePath(pathsConfig.app.products);
    revalidatePath(pathsConfig.app.home);
    revalidatePath(`/home/products/${data.productId}`);

    return { success: true };
  },
  {
    schema: UpdateBayya3eenProductSchema,
  },
);

export const updateProductShippingAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const { data: auth } = await client.auth.getUser();
    const authUserId = auth.user?.id ?? null;

    const { error } = await client
      .from('products')
      .update({
        ...shippingColumns(data),
        updated_by: authUserId,
        updated_at: new Date().toISOString(),
      } as never)
      .eq('id', data.productId);

    if (error) {
      throw toActionError(error);
    }

    revalidatePath(pathsConfig.app.products);
    revalidatePath(`/home/products/${data.productId}`);

    return { success: true };
  },
  {
    schema: UpdateProductShippingSchema,
  },
);

export const updateProductDiscountAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const { data: auth } = await client.auth.getUser();

    // The database turns the discount into the merchant payout and the
    // affiliate commission, and refuses it on a live product outside the limits.
    const { error } = await client
      .from('products')
      .update({
        discount_pct: data.discountPct,
        updated_by: auth.user?.id ?? null,
        updated_at: new Date().toISOString(),
      } as never)
      .eq('id', data.productId)
      .eq('owner_type', 'merchant');

    if (error) {
      throw toActionError(error);
    }

    revalidatePath(pathsConfig.app.products);
    revalidatePath(`/home/products/${data.productId}`);

    return { success: true };
  },
  {
    schema: UpdateProductDiscountSchema,
  },
);

const UpdateCommissionSchema = z.object({
  productId: z.string().uuid(),
  commissionRate: z.coerce.number().min(0).max(40),
});

/** Seller commission is derived from merchant customer/seller prices — admin cannot override. */
export const updateProductCommissionAction = enhanceAction(
  async () => {
    throw new Error(
      'عمولة البيّاع بتتحدد من فرق سعر العميل وسعر البيّاع اللي حاطه التاجر · مش قابلة للتعديل من الأدمن',
    );
  },
  {
    schema: UpdateCommissionSchema,
  },
);

const DeleteProductSchema = z.object({
  productId: z.string().uuid(),
});

export const deleteProductAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();

    const { error } = await client
      .from('products')
      .delete()
      .eq('id', data.productId);

    if (error) {
      throw toActionError(error);
    }

    revalidatePath(pathsConfig.app.products);
    revalidatePath(pathsConfig.app.home);

    return { success: true as const };
  },
  {
    schema: DeleteProductSchema,
  },
);
