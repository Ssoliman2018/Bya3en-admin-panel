/**
 * The browser keeps the affiliate-link clicks it made (id + when the attribution window ends) in one cookie,
 * and sends them with the quote and the order. The database decides which one wins (last link, 7 days),
 * so a click id is only a claim: it cannot change a price by itself.
 */

export const VISITOR_COOKIE = 'by_vid';
export const CLICKS_COOKIE = 'by_clicks';
const MAX_CLICKS = 20;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export type StoredClick = { id: string; exp: number };

export function parseClicks(
  value: string | undefined,
  now = Date.now(),
): StoredClick[] {
  if (!value) return [];
  return value
    .split('.')
    .map((part) => {
      const [id = '', exp = ''] = part.split('~');
      return { id, exp: Number(exp) };
    })
    .filter(
      (c) => UUID.test(c.id) && Number.isFinite(c.exp) && c.exp * 1000 > now,
    );
}

export function addClick(
  value: string | undefined,
  click: StoredClick,
): StoredClick[] {
  const rest = parseClicks(value).filter((c) => c.id !== click.id);
  return [...rest, click].slice(-MAX_CLICKS);
}

export function serializeClicks(list: StoredClick[]) {
  return list.map((c) => `${c.id}~${c.exp}`).join('.');
}

export function clickIds(value: string | undefined) {
  return parseClicks(value).map((c) => c.id);
}
