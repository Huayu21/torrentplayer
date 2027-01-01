// SPDX-License-Identifier: MIT OR Apache-2.0

/**
 * Tiny message catalog for the interface.
 *
 * English source strings double as keys; `zh-CN` maps them to Simplified Chinese. In the app the
 * interface starts in Chinese (the user can switch to English in Settings → About), and any
 * string without a translation falls back to its English source. Outside a browser (unit tests)
 * English is used, so assertions on the original wording keep holding.
 */

import { zhCN } from './locales/zh-CN';

export type Locale = 'en' | 'zh-CN';

/** The languages the interface offers, in the order the settings show them. */
export const LOCALES: readonly { value: Locale; label: string }[] = [
  { value: 'zh-CN', label: '简体中文' },
  { value: 'en', label: 'English' },
];

const STORAGE_KEY = 'torrentplayer.locale';

function initialLocale(): Locale {
  if (typeof window === 'undefined') {
    return 'en';
  }
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved === 'en' || saved === 'zh-CN') {
      return saved;
    }
  } catch {
    // Storage may be unavailable; fall through to the default.
  }
  return 'zh-CN';
}

let current = $state<Locale>(initialLocale());

/** The language the interface is showing now. */
export function locale(): Locale {
  return current;
}

/**
 * Switches the interface language and remembers the choice. The page reloads so messages built
 * once at import time (constants and menus) pick up the new language too.
 */
export function setLocale(next: Locale): void {
  current = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // Not persisted, but the switch still applies for this session.
  }
  if (typeof window !== 'undefined') {
    window.location.reload();
  }
}

/**
 * Translates an English source string, filling `{name}` placeholders from `vars`. Unknown
 * strings come back unchanged (English), which is also what tests and non-browser runs see.
 */
export function t(source: string, vars?: Record<string, string | number>): string {
  const text = current === 'zh-CN' ? (zhCN[source] ?? source) : source;
  if (vars === undefined) {
    return text;
  }
  return text.replace(/\{(\w+)\}/g, (match: string, name: string): string => {
    const value = vars[name];
    return value === undefined ? match : String(value);
  });
}
