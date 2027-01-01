// SPDX-License-Identifier: MIT OR Apache-2.0

/**
 * The network indicator's reading of the backend's network status: a tone and a short label for
 * the footer and the player's status line, the lines of its tooltip, and the subscription that
 * keeps it current (`network_status` once, then every `network-status` event).
 */

import type { IncomingPeersStatus } from './bindings/IncomingPeersStatus';
import { t } from './i18n.svelte';
import { follow } from './follow';
import type { NetworkModeKind } from './bindings/NetworkModeKind';
import {
  NETWORK_STATUS_EVENT,
  PUBLIC_IP_EVENT,
  networkStatus,
  publicIp,
  type NetworkStatus,
  type PublicIp,
} from './ipc';

/** Gray (direct), green (protected), yellow (checking), or red (blocked or failed). */
export type NetworkTone = 'direct' | 'protected' | 'pending' | 'blocked';

export interface NetworkSummary {
  tone: NetworkTone;
  /** For example `Protected · 10.64.0.1` or `Kill switch: traffic blocked (…)`. */
  label: string;
  /** Lines for the tooltip: mode, endpoint, uptime, the latest events. */
  details: string[];
}

export const MODE_NAMES: Record<NetworkModeKind, string> = {
  direct: t('Direct (no VPN or proxy)'),
  socks5: t('SOCKS5 proxy'),
  wireGuard: 'WireGuard',
};

/** Events shown in the tooltip. */
const TOOLTIP_EVENTS = 3;

/** `10.64.0.1:1080` → `10.64.0.1`, `[::1]:1080` → `::1`; anything else unchanged. */
export function hostOf(endpoint: string): string {
  const bracketed = /^\[([^\]]+)\]:\d+$/.exec(endpoint);
  if (bracketed?.[1] !== undefined) {
    return bracketed[1];
  }
  const plain = /^([^:]+):\d+$/.exec(endpoint);
  return plain?.[1] ?? endpoint;
}

/** `45 s` → `under a minute`, then `12 min`, `2 h 5 min`, `3 d 4 h`. */
export function formatUptime(ms: number): string {
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  if (minutes < 1) {
    return t('under a minute');
  }
  if (minutes < 60) {
    return t('{n} min', { n: minutes });
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    return t('{n} h {m} min', { n: hours, m: minutes % 60 });
  }
  return t('{n} d {m} h', { n: Math.floor(hours / 24), m: hours % 24 });
}

function clock(ms: number): string {
  return new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
}

/** Where protected traffic goes, for the label: the proxy's host or the WireGuard endpoint. */
function protectedVia(status: NetworkStatus): string {
  if (status.endpoint === null) {
    return MODE_NAMES[status.mode];
  }
  return status.mode === 'socks5' ? hostOf(status.endpoint) : status.endpoint;
}

/** What the indicator shows for `status` at time `nowMs`. */
export function describeNetwork(status: NetworkStatus, nowMs: number): NetworkSummary {
  const state = status.state;
  let tone: NetworkTone;
  let label: string;
  switch (state.kind) {
    case 'direct':
      tone = 'direct';
      label = t('Direct · no VPN');
      break;
    case 'connected':
      tone = 'protected';
      label = t('Protected · {via}', { via: protectedVia(status) });
      break;
    case 'connecting':
      tone = 'pending';
      label = t('Connecting…');
      break;
    case 'reconnecting':
      tone = 'pending';
      label = t('Reconnecting…');
      break;
    case 'killSwitchActive':
      tone = 'blocked';
      label = t('Kill switch: traffic blocked ({reason})', { reason: state.reason });
      break;
    case 'error':
      tone = 'blocked';
      // Direct mode has nothing to fail: the backend is holding traffic until the user confirms
      // a settings change (the removed VPN adapter mode).
      label =
        status.mode === 'direct'
          ? t('Traffic blocked: {reason}', { reason: state.reason })
          : t('Network error: {reason}', { reason: state.reason });
      break;
    case 'disconnected':
      tone = 'blocked';
      label = t('Network stopped · traffic blocked');
      break;
  }

  const details = [t('Mode: {mode}', { mode: MODE_NAMES[status.mode] })];
  if (status.endpoint !== null) {
    details.push(t('Endpoint: {endpoint}', { endpoint: status.endpoint }));
  }
  if (status.connectedSinceMs !== null) {
    details.push(
      t('Connected for {duration}', {
        duration: formatUptime(nowMs - status.connectedSinceMs),
      }),
    );
  }
  if (status.killSwitchEngaged) {
    details.push(t('Kill switch: torrent traffic is blocked until the connection works.'));
  } else if (status.mode !== 'direct' && !status.udpAllowed) {
    details.push(t('DHT and UDP trackers are off in this mode.'));
  }
  const recent = status.events.slice(-TOOLTIP_EVENTS).reverse();
  if (recent.length > 0) {
    details.push('', ...recent.map((e) => `${clock(e.atMs)}  ${e.message}`));
  }
  return { tone, label, details };
}

/** Whether torrent traffic is blocked because a protected mode is not connected. */
export function trafficPaused(status: NetworkStatus | null): boolean {
  return status !== null && status.killSwitchEngaged;
}

/**
 * What the player says instead of "Buffering…" when the kill switch is the reason, or null
 * when traffic is not blocked.
 */
export function pausedMessage(status: NetworkStatus | null): string | null {
  if (status === null || !trafficPaused(status)) {
    return null;
  }
  if (status.state.kind === 'connecting') {
    return t('Connecting to the VPN or proxy…');
  }
  return status.mode === 'direct'
    ? t('Traffic blocked — choose a connection in Settings → Network & VPN')
    : t('VPN/proxy disconnected — downloads blocked until it reconnects');
}

/**
 * The banner above the queue while torrent traffic is blocked, or null when it is not: rows
 * would otherwise say "Finding peers…" with no hint why.
 */
export function queueBlockedNotice(status: NetworkStatus | null): string | null {
  if (status === null || !trafficPaused(status)) {
    return null;
  }
  return status.mode === 'direct'
    ? t('Downloads are blocked until you choose a connection in Network & VPN settings.')
    : t(
        'Downloads are blocked: the VPN or proxy is not connected. They continue by themselves when it reconnects.',
      );
}

/**
 * Calls `onStatus` with the current network status and then with every change, until the
 * returned function is called.
 */
export function followNetwork(onStatus: (status: NetworkStatus) => void): () => void {
  return follow(NETWORK_STATUS_EVENT, onStatus, networkStatus);
}

/** An address with every digit hidden, keeping its shape: `•••.•••.•••.•••`, `••••:••••:…`. */
export function maskIp(address: string): string {
  if (address.includes(':')) {
    return '••••:••••:…';
  }
  return address
    .split('.')
    .map(() => '•••')
    .join('.');
}

/**
 * The public addresses for the status bar: `short` (the IPv4 address, or the IPv6 one without
 * IPv4) and tooltip lines with both and when they were checked. With `hidden`, the addresses
 * are masked (for screen sharing and demos).
 */
export function describePublicIp(
  ip: PublicIp,
  nowMs: number,
  hidden = false,
): { short: string; details: string[] } {
  const ago = Math.max(0, Math.round((nowMs - ip.checkedAtMs) / 60_000));
  const show = (address: string | null): string =>
    address === null ? t('none') : hidden ? maskIp(address) : address;
  const when = ago === 0 ? t('just now') : t('{n} min ago', { n: ago });
  return {
    short: show(ip.ipv4 ?? ip.ipv6 ?? ip.ip),
    details: [
      t('Public IPv4: {address}', { address: show(ip.ipv4) }),
      t('Public IPv6: {address}', { address: show(ip.ipv6) }),
      t('Checked {when} via {service}', { when, service: ip.service }),
    ],
  };
}

/**
 * Follows the status bar's public addresses (null while unknown, blocked, or turned off).
 * Returns a function that stops following.
 */
export function followPublicIp(onIp: (ip: PublicIp | null) => void): () => void {
  return follow(PUBLIC_IP_EVENT, onIp, publicIp);
}

/**
 * What the incoming-peers setting does in each mode: where TorrentPlayer listens, and what the user
 * may need to do for peers to reach it.
 */
export const INCOMING_HELP: Record<NetworkModeKind, string> = {
  direct: t(
    'Listens on every network interface, so your firewall may ask to allow TorrentPlayer. Behind a router, forward the port or turn on UPnP.',
  ),
  socks5: t(
    'Not available with a SOCKS5 proxy: it cannot accept incoming connections, so TorrentPlayer does not listen at all in this mode.',
  ),
  wireGuard: t(
    'Listens only inside the WireGuard tunnel, never on your own networks. Peers reach it only if your VPN provider forwards this port to your tunnel address.',
  ),
};

/** Whether every address is a wildcard (`0.0.0.0:6881`, `[::]:6881`). */
function everyInterface(addresses: string[]): boolean {
  return addresses.every((a) => a.startsWith('0.0.0.0:') || a.startsWith('[::]:'));
}

/** One line for the incoming-connection listener's state, for the status view. */
export function describeIncoming(status: IncomingPeersStatus): string {
  switch (status.kind) {
    case 'off':
      return t('Off');
    case 'idle':
      return t('Not listening: {reason}', { reason: t(status.reason) });
    case 'paused':
      return t('Closed while traffic is blocked');
    case 'unsupported':
      return t('Not available: {reason}', { reason: t(status.reason) });
    case 'failed':
      return t('Could not open the port: {reason}', { reason: t(status.reason) });
    case 'listening': {
      const where = everyInterface(status.addresses)
        ? t('all interfaces')
        : status.addresses.join(', ');
      return t('Listening on port {port} ({where}){upnp}', {
        port: status.port,
        where,
        upnp: status.upnp ? t(' · UPnP requested') : '',
      });
    }
  }
}
