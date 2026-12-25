// Home feeds in pages of the size asked for. X ignores the count and sends 35
// to 80 posts, so the rest of its page is kept for a while and handed out by
// the following cursors; nothing is skipped or fetched twice.
import type { Rettiwt } from "rettiwt-api";
import type { Resolved } from "../accounts/accounts.js";
import { type Env, store } from "../shared/env.js";
import { AccountError } from "../shared/errors.js";

const OWN_CURSOR = /^page:([\w-]{36}):(\d+)$/;

export async function homeFeed(
  env: Env,
  account: Resolved,
  r: Rettiwt,
  feed: "recommended" | "followed",
  count: number,
  cursor?: string
): Promise<{ list: unknown[]; next?: string }> {
  const owner = `${account.accountId} ${feed}`;
  const own = cursor?.match(OWN_CURSOR);
  if (own) {
    const page = await store(env).feedPage(own[1], owner);
    if (!page) throw new AccountError("this cursor has expired; start again without one", 410);
    account.skippedX = true;
    return slice(JSON.parse(page), own[1], Number(own[2]), count);
  }

  const { list, next } = await r.user[feed](cursor);
  if (list.length <= count) return { list, next };
  try {
    const page = { list, next };
    return slice(page, await store(env).saveFeedPage(owner, JSON.stringify(page)), 0, count);
  } catch (e) {
    console.error("feed page not kept, returning all of it:", e);
    return { list, next };
  }
}

function slice(page: { list: unknown[]; next?: string }, id: string, start: number, count: number) {
  const end = start + count;
  return {
    list: page.list.slice(start, end),
    next: end < page.list.length ? `page:${id}:${end}` : page.next,
  };
}
