// Local chat cache — WhatsApp-style stale-while-revalidate.
// Sidebar list + messages for the 30 most-recently-opened chats live in
// localStorage (synchronous = zero-flicker first paint). LRU eviction keeps it small.

const CHATS_KEY = "wa-cache-chats-v1";
const MSG_PREFIX = "wa-cache-msgs-v1:";
const INDEX_KEY = "wa-cache-msgs-index-v1";
const MAX_CACHED_CHATS = 30;
const MAX_CACHED_MSGS = 60;

function read<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* quota / private mode — cache is best-effort */
  }
}

export function loadChatsCache<C>(): C[] | null {
  return read<C[]>(CHATS_KEY);
}
export function saveChatsCache<C>(chats: C[]) {
  write(CHATS_KEY, chats);
}

export function loadMsgsCache<M>(phone: string): { messages: M[]; hasMore: boolean } | null {
  return read<{ messages: M[]; hasMore: boolean }>(MSG_PREFIX + phone);
}

export function saveMsgsCache<M>(phone: string, messages: M[], hasMore: boolean) {
  write(MSG_PREFIX + phone, { messages: messages.slice(-MAX_CACHED_MSGS), hasMore });
  // LRU index: most-recent first, evict beyond the cap
  const index = (read<string[]>(INDEX_KEY) || []).filter((p) => p !== phone);
  index.unshift(phone);
  for (const evicted of index.splice(MAX_CACHED_CHATS)) {
    try {
      localStorage.removeItem(MSG_PREFIX + evicted);
    } catch {
      /* ignore */
    }
  }
  write(INDEX_KEY, index);
}
