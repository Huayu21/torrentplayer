<!-- SPDX-License-Identifier: MIT OR Apache-2.0 -->
<script lang="ts">
  import type { StreamStats } from '../bindings/StreamStats';
  import { formatBytes, formatMillis, formatPercent, formatRate } from '../format';
  import { t } from '../i18n.svelte';

  interface Props {
    /** The player's latest stats (it polls once a second; the overlay does not poll itself). */
    stats: StreamStats | null;
    /** The last polling error, if any. */
    error: string | null;
  }

  let { stats, error }: Props = $props();
</script>

<aside class="overlay" aria-label={t('Streaming debug overlay')}>
  <div class="title">{t('Debug (D to hide)')}</div>
  {#if error}
    <div class="row error">{error}</div>
  {/if}
  {#if stats}
    <dl>
      <dt>{t('state')}</dt>
      <dd>{stats.state}{stats.engine ? ` · ${stats.engine}` : ''}</dd>
      <dt>{t('down / up')}</dt>
      <dd>{formatRate(stats.downloadBps)} / {formatRate(stats.uploadBps)}</dd>
      <dt>{t('peers')}</dt>
      <dd>
        {t('{live} live · {connecting} connecting · {seen} seen', {
          live: stats.peersLive,
          connecting: stats.peersConnecting,
          seen: stats.peersSeen,
        })}
      </dd>
      <dt>{t('file')}</dt>
      <dd>
        {t('{percent} of {size}', {
          percent: formatPercent(stats.fileDownloaded, stats.fileLength),
          size: formatBytes(stats.fileLength),
        })}
      </dd>
      <dt>{t('buffered')}</dt>
      <dd>
        {formatBytes(stats.bufferedBytes)}{stats.bufferedSecs === null
          ? ''
          : ` · ${stats.bufferedSecs.toFixed(1)} s`}
      </dd>
      <dt>{t('server 1st byte')}</dt>
      <dd>{formatMillis(stats.serverFirstByteMs)}</dd>
      <dt>{t('first frame')}</dt>
      <dd>{formatMillis(stats.firstFrameMs)}</dd>
      <dt>{t('last seek')}</dt>
      <dd>{formatMillis(stats.lastSeekMs)} {t('({n} seeks)', { n: stats.seeks })}</dd>
    </dl>
    <div class="pieces" aria-label={t('Piece map')}>
      {#each stats.pieceMap as cell, i (i)}
        <span style:opacity={(0.08 + (cell / 255) * 0.92).toFixed(2)}></span>
      {/each}
    </div>
    {#if stats.anchors.length > 0}
      <div class="anchors">
        {#each stats.anchors as anchor, i (i)}
          <div>{anchor.purpose} @ {formatBytes(anchor.offset)}</div>
        {/each}
      </div>
    {/if}
  {:else if !error}
    <div class="row">{t('Loading…')}</div>
  {/if}
</aside>

<style>
  .overlay {
    position: absolute;
    top: 0.75rem;
    right: 0.75rem;
    z-index: 3;
    width: min(22rem, calc(100% - 1.5rem));
    padding: 0.75rem 0.9rem;
    border-radius: 0.5rem;
    background: rgb(8 8 10 / 78%);
    color: #d9d4ca;
    font-family: ui-monospace, 'Cascadia Mono', Menlo, Consolas, monospace;
    font-size: 0.72rem;
    line-height: 1.45;
    pointer-events: none;
    backdrop-filter: blur(6px);
  }

  .title {
    margin-bottom: 0.4rem;
    color: var(--accent);
  }

  dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 0 0.75rem;
    margin: 0;
  }

  dt {
    color: #8f8b84;
  }

  dd {
    margin: 0;
    font-variant-numeric: tabular-nums;
  }

  .pieces {
    display: flex;
    height: 0.5rem;
    margin-top: 0.6rem;
    overflow: hidden;
    border-radius: 2px;
    background: #1b1a17;
  }

  .pieces span {
    flex: 1;
    background: var(--accent);
  }

  .anchors {
    margin-top: 0.5rem;
    color: #8f8b84;
  }

  .error {
    color: #e8907a;
  }
</style>
