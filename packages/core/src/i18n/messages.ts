// Message keys and the Messages lookup (contracts/catalogue.md § Messages). 002 ships English only;
// 008 adds locales behind the same function and keeps the keys.

export const MESSAGE_KEYS = [
  'classifier.age',
  'age.apparent',
  'age.years',
  'age.to',
  'live.noFace',
  'permission.explain.title',
  'permission.explain.body',
  'permission.explain.continue',
  'permission.denied.body',
  'permission.denied.gallery',
  'permission.denied.askAgain',
  'permission.blocked.body',
  'permission.blocked.openSettings',
  'camera.none',
  'camera.unavailable',
  'analysis.unavailable',
  'common.tryAgain',
  'picker.label',
  'picker.locked',
  'picker.hint',
  'lens.switch',
  'lens.front',
  'lens.back',
] as const;

export type MessageKey = (typeof MESSAGE_KEYS)[number];

/** Returns the localized text of a key. */
export type Messages = (key: MessageKey) => string;

export type MessageTable = Readonly<Record<MessageKey, string>>;

/** A Messages function over one table. */
export function createMessages(table: MessageTable): Messages {
  return (key) => table[key];
}
