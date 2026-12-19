import { NextResponse, type NextRequest } from 'next/server';

import {
  addClick,
  CLICKS_COOKIE,
  serializeClicks,
  VISITOR_COOKIE,
} from '~/lib/clicks';
import { IS_PRODUCTION } from '~/lib/env';
import { getSupabase } from '~/lib/supabase-server';

/**
 * An affiliate link: bayya3een.app/l/<code>.
 * Records the click (once per visitor within 30 minutes counts), remembers it in the browser for the
 * attribution window, and opens the product page. Link-preview robots (WhatsApp, Facebook, Telegram…) are
 * sent to the product page without a click, so sharing a link does not count as opening it.
 */

const PREVIEW_BOTS =
  /whatsapp|facebookexternalhit|facebot|meta-externalagent|telegrambot|twitterbot|slackbot|discordbot|linkedinbot|skypeuripreview|viber|snapchat|pinterest|embedly|googlebot|bingbot|applebot|yandex|bot\/|crawler|spider|preview/i;

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ code: string }> },
) {
  const { code } = await context.params;
  const clean = code.toLowerCase();
  const home = new URL('/', request.url);
  if (!/^[a-z0-9]{7}$/.test(clean)) {
    return NextResponse.redirect(home);
  }

  const supabase = await getSupabase();
  const ua = request.headers.get('user-agent') ?? '';

  if (PREVIEW_BOTS.test(ua)) {
    const { data } = await supabase.rpc('link_target', { p_code: clean });
    const slug = (data as { slug?: string } | null)?.slug;
    return NextResponse.redirect(
      slug ? new URL(`/p/${slug}`, request.url) : home,
    );
  }

  const visitor =
    request.cookies.get(VISITOR_COOKIE)?.value ?? crypto.randomUUID();
  const { data, error } = await supabase.rpc('record_link_click', {
    p_code: clean,
    p_visitor: visitor,
  });
  if (error || !data) {
    return NextResponse.redirect(home);
  }

  const result = data as {
    valid: boolean;
    slug: string | null;
    clickId?: string;
    expiresAt?: string;
  };
  const response = NextResponse.redirect(
    result.slug ? new URL(`/p/${result.slug}`, request.url) : home,
  );
  const cookie = {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: IS_PRODUCTION,
    path: '/',
  };

  response.cookies.set(VISITOR_COOKIE, visitor, {
    ...cookie,
    maxAge: 60 * 60 * 24 * 365,
  });

  if (result.valid && result.clickId && result.expiresAt) {
    const exp = Math.floor(Date.parse(result.expiresAt) / 1000);
    const list = addClick(request.cookies.get(CLICKS_COOKIE)?.value, {
      id: result.clickId,
      exp,
    });
    const last = Math.max(...list.map((c) => c.exp));
    response.cookies.set(CLICKS_COOKIE, serializeClicks(list), {
      ...cookie,
      maxAge: Math.max(60, last - Math.floor(Date.now() / 1000)),
    });
  }

  return response;
}
