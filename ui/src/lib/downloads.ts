// SPDX-License-Identifier: MIT OR Apache-2.0

/**
 * Background downloading of the queue, as the backend reports it (`queue_downloads`): what
 * each item is doing, and how the connection is shared with the video being watched.
 * Pure wording and arithmetic, so the queue rows stay simple.
 */

import type { DownloadsSnapshot } from './bindings/DownloadsSnapshot';
import type { ItemDownload } from './bindings/ItemDownload';
import type { LinkUse } from './bindings/LinkUse';
import { formatRate } from './format';
import { t } from './i18n.svelte';

export type { DownloadsSnapshot, ItemDownload, LinkUse };

/** States in which an item is moving data. */
const MOVING = new Set<ItemDownload['state']>(['downloading', 'connecting', 'watching']);

/** "45 s", "4 min", "1 h 20 min". */
export function formatEta(secs: number | null): string | null {
  if (secs === null || !Number.isFinite(secs) || secs < 0) {
    return null;
  }
  if (secs < 60) {
    return t('{n} s', { n: Math.max(1, Math.round(secs)) });
  }
  const mins = Math.round(secs / 60);
  if (mins < 60) {
    return t('{n} min', { n: mins });
  }
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m === 0 ? t('{n} h', { n: h }) : t('{n} h {m} min', { n: h, m });
}

/** The share downloaded, 0–1, or null while the length is unknown. */
export function progressOf(d: ItemDownload): number | null {
  if (d.length === null || d.length <= 0) {
    return null;
  }
  return Math.min(1, Math.max(0, d.downloaded / d.length));
}

function percent(d: ItemDownload): string | null {
  const p = progressOf(d);
  return p === null ? null : `${String(Math.floor(p * 100))}%`;
}

function peers(n: number): string {
  return n === 1 ? t('{n} peer', { n }) : t('{n} peers', { n });
}

/**
 * One line about an item's download: `↓ 2.4 MB/s · 14 peers · 37% · 4 min left`, or what it
 * waits for. `maxActive` is the limit of downloads at once, when known. Null when there is
 * nothing to say (an unknown, untouched item).
 */
export function describeDownload(d: ItemDownload, maxActive: number | null = null): string | null {
  const parts: string[] = [];
  const pct = percent(d);
  switch (d.state) {
    case 'downloading':
    case 'watching': {
      parts.push(`↓ ${formatRate(d.downloadBps)}`, peers(d.peersLive));
      if (pct !== null) {
        parts.push(pct);
      }
      const eta = formatEta(d.etaSecs);
      if (eta !== null) {
        parts.push(t('{eta} left', { eta }));
      }
      if (d.limited && d.state === 'downloading') {
        parts.push(t('slowed for playback'));
      }
      break;
    }
    case 'complete':
      // Finished torrents keep sharing until the user pauses or removes them.
      parts.push(d.uploading ? t('Downloaded · sharing with others') : t('Downloaded'));
      break;
    case 'connecting':
      parts.push(
        d.peersSeen > 0
          ? t('Connecting to peers ({n} found)', { n: d.peersSeen })
          : t('Finding peers…'),
      );
      if (pct !== null && d.downloaded > 0) {
        parts.push(pct);
      }
      break;
    case 'starting':
      parts.push(t('Starting…'));
      break;
    case 'queued':
      parts.push(
        d.waitReason === 'playback'
          ? t('Waiting for playback: the video playing needs the bandwidth')
          : d.waitReason === 'limit'
            ? maxActive === null
              ? t('Waiting: your limit of downloads at once (Settings → Bandwidth)')
              : t('Waiting: up to {n} queued videos download at once (Settings → Bandwidth)', {
                  n: maxActive,
                })
            : t('Waiting'),
      );
      if (pct !== null && d.downloaded > 0) {
        parts.push(pct);
      }
      break;
    case 'paused':
      // Only the user pauses; nothing resumes it but the user.
      parts.push(t('Paused by you'));
      if (pct !== null && d.downloaded > 0) {
        parts.push(pct);
      }
      break;
    case 'failed':
      parts.push(
        d.error === null
          ? t('Could not start; trying again soon')
          : t('{error} Trying again soon.', { error: d.error }),
      );
      break;
  }
  // Sharing with other peers, whatever else it is doing. A paused video in a torrent that
  // keeps sharing for its other videos shows no upload of its own.
  if (d.uploadBps > 0 && d.state !== 'paused') {
    parts.push(`↑ ${formatRate(d.uploadBps)}`);
  }
  return parts.length === 0 ? null : parts.join(' · ');
}

/** The app's total transfer rates: `↓ 2.4 MB/s · ↑ 120 KB/s`. */
export function describeRates(link: LinkUse): string {
  return `↓ ${formatRate(link.usedBps)} · ↑ ${formatRate(link.uploadBps)}`;
}

/**
 * The colour of an item's status: `playable` (green: its start and end are downloaded, or all
 * of it, or it is playing), `downloading` (yellow: connected to peers and downloading, not
 * playable yet), or `waiting` (grey: no peer yet, queued, or paused).
 */
export type Tone = 'playable' | 'downloading' | 'waiting';

export function toneOf(d: ItemDownload): Tone {
  if (d.startable || d.state === 'complete' || d.state === 'watching') {
    return 'playable';
  }
  if (d.state === 'downloading' && d.peersLive > 0) {
    return 'downloading';
  }
  return 'waiting';
}

/**
 * An item's download as shown: pausing and resuming show at once, before the backend's next
 * report (about a second later). The user's pause shows first, as there.
 */
export function withPause(paused: boolean, d: ItemDownload | undefined): ItemDownload | undefined {
  if (d === undefined || d.state === 'watching') {
    return d;
  }
  if (paused) {
    return d.state === 'paused'
      ? d
      : { ...d, state: 'paused', downloadBps: 0, uploadBps: 0, etaSecs: null };
  }
  return d.state === 'paused' ? { ...d, state: 'queued' } : d;
}

/**
 * The progress bar's tooltip: the user's pause, what a waiting item waits for (its status line),
 * or what the colour means.
 */
export function barTitle(d: ItemDownload, maxActive: number | null = null): string {
  switch (d.state) {
    case 'paused':
      return t('Paused by you');
    case 'queued':
    case 'starting':
    case 'failed':
      return describeDownload(d, maxActive) ?? t('Waiting');
    default:
      break;
  }
  switch (toneOf(d)) {
    case 'playable':
      return t('Ready to play');
    case 'downloading':
      return t('Downloading, not ready to play yet');
    case 'waiting':
      return t('Waiting for peers');
  }
}

/** Whether an item is moving data now (for a live progress bar). */
export function isMoving(d: ItemDownload): boolean {
  return MOVING.has(d.state);
}

/**
 * Whether the pause button applies: anything but the video being watched. Pausing stops both
 * downloading and sharing, so it applies to finished items too.
 */
export function canPause(d: ItemDownload | undefined): boolean {
  return d?.state !== 'watching';
}

/**
 * A summary of the connection: `Speed ≈ 12 MB/s · 9.8 MB/s in use · 3 downloading`, plus
 * how playback is doing when a video plays.
 */
export function describeLink(link: LinkUse): string | null {
  if (link.capacityBps === 0 && link.usedBps === 0 && link.active === 0) {
    return null;
  }
  const parts: string[] = [];
  if (link.capacityBps > 0) {
    parts.push(t('Speed ≈ {rate}', { rate: formatRate(link.capacityBps) }));
  }
  parts.push(t('{rate} in use', { rate: formatRate(link.usedBps) }));
  if (link.active > 0) {
    parts.push(
      link.maxActive === null
        ? t('{n} downloading', { n: link.active })
        : t('{a} of max {m} downloading', { a: link.active, m: link.maxActive }),
    );
  }
  if (link.playbackNeedBps !== null) {
    parts.push(
      link.pressure === 'starving'
        ? t('queue held for the video playing')
        : link.pressure === 'guarded'
          ? t('the video playing comes first')
          : t('playback has enough'),
    );
  }
  return parts.join(' · ');
}

/** The snapshot's items by id. */
export function byId(snapshot: DownloadsSnapshot | null): ReadonlyMap<string, ItemDownload> {
  return new Map((snapshot?.items ?? []).map((d) => [d.id, d]));
}
