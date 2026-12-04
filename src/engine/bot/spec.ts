/**
 * Who a DartBot is. A bot is one of 20 levels, or a custom bot with a target three-dart average
 * and (optionally) a checkout percentage. Its settings are kept in its player id, so a match
 * saved with a bot always knows how that bot played and replays the same.
 */
export type BotSpec =
  | { readonly kind: 'level'; readonly level: number }
  | { readonly kind: 'custom'; readonly average: number; readonly checkoutPct: number | null };

export const BOT_MIN_LEVEL = 1;
export const BOT_MAX_LEVEL = 20;
export const BOT_MIN_AVERAGE = 10;
export const BOT_MAX_AVERAGE = 120;
export const BOT_MIN_CHECKOUT = 1;
export const BOT_MAX_CHECKOUT = 100;

/** Bot ids start with the guest prefix (guests and bots have no profile), then `bot-`. */
export const BOT_PREFIX = 'guest-bot-';

const pad = (n: number, width: number) => String(Math.round(n)).padStart(width, '0');

/** `guest-bot-L07-k3f` for level 7, `guest-bot-A065C030-k3f` for a custom bot (C--- = default checkout). */
export function botId(spec: BotSpec, nonce: string): string {
  const code =
    spec.kind === 'level'
      ? `L${pad(spec.level, 2)}`
      : `A${pad(spec.average, 3)}C${spec.checkoutPct === null ? '---' : pad(spec.checkoutPct, 3)}`;
  return `${BOT_PREFIX}${code}-${nonce}`;
}

/** The bot a player id names, or null if it isn't a bot's. Out-of-range settings are rejected. */
export function parseBotId(id: string): BotSpec | null {
  if (!id.startsWith(BOT_PREFIX)) return null;
  const rest = id.slice(BOT_PREFIX.length);
  const level = /^L(\d{2})-/.exec(rest);
  if (level) {
    const n = Number(level[1]);
    return n >= BOT_MIN_LEVEL && n <= BOT_MAX_LEVEL ? { kind: 'level', level: n } : null;
  }
  const custom = /^A(\d{3})C(\d{3}|---)-/.exec(rest);
  if (custom) {
    const average = Number(custom[1]);
    const checkoutPct = custom[2] === '---' ? null : Number(custom[2]);
    if (average < BOT_MIN_AVERAGE || average > BOT_MAX_AVERAGE) return null;
    if (checkoutPct !== null && (checkoutPct < BOT_MIN_CHECKOUT || checkoutPct > BOT_MAX_CHECKOUT)) return null;
    return { kind: 'custom', average, checkoutPct };
  }
  return null;
}

export const isBotId = (id: string): boolean => parseBotId(id) !== null;

/** "DartBot 7" or "DartBot 65 avg" (with "· 30% finish" if a checkout percentage was set). */
export function botName(spec: BotSpec): string {
  if (spec.kind === 'level') return `DartBot ${spec.level}`;
  return `DartBot ${spec.average} avg${spec.checkoutPct === null ? '' : ` · ${spec.checkoutPct}% finish`}`;
}
