<!-- SPDX-License-Identifier: MIT OR Apache-2.0 -->
<script lang="ts">
  import { onMount } from 'svelte';
  import {
    chooseFfmpegDir,
    errorMessage,
    mediaTools,
    type MediaToolsDto,
    type Settings,
    type SettingsView,
  } from '../../ipc';
  import { t } from '../../i18n.svelte';
  import Field from './Field.svelte';
  import Toggle from './Toggle.svelte';

  interface Props {
    settings: Settings;
    view: SettingsView;
    errors: Record<string, string>;
    update: (path: string, value: unknown) => void;
    /** Shows settings saved by the folder picker. */
    onView: (view: SettingsView) => void;
  }

  let { settings, view, errors, update, onView }: Props = $props();

  /** Longer than the settings page takes to save a change, so a new folder is searched. */
  const RECHECK_AFTER_MS = 600;

  const a = $derived(settings.advanced);
  let tools = $state<MediaToolsDto | null>(null);
  let toolsError = $state<string | null>(null);
  let checking = $state(false);
  let picking = $state(false);
  let checkRequest = 0;

  /** Looks for ffprobe and ffmpeg again, with the saved folder setting. */
  async function check(): Promise<void> {
    const request = ++checkRequest;
    checking = true;
    toolsError = null;
    try {
      const found = await mediaTools();
      if (request === checkRequest) {
        tools = found;
      }
    } catch (reason: unknown) {
      if (request === checkRequest) {
        toolsError = errorMessage(reason);
      }
    } finally {
      if (request === checkRequest) {
        checking = false;
      }
    }
  }

  function usePath(): void {
    update('advanced.ffmpegDir', null);
    setTimeout(() => void check(), RECHECK_AFTER_MS);
  }

  async function pickFolder(): Promise<void> {
    picking = true;
    toolsError = null;
    try {
      // The picker checks and saves the folder: the only way to choose one, since FFmpeg from it
      // runs. The field is read-only.
      const saved = await chooseFfmpegDir();
      if (saved !== null) {
        onView(saved);
        void check();
      }
    } catch (reason: unknown) {
      toolsError = errorMessage(reason);
    } finally {
      picking = false;
    }
  }

  const toolsSummary = $derived.by(() => {
    if (toolsError !== null) {
      return toolsError;
    }
    if (tools === null) {
      return t('Looking for FFmpeg…');
    }
    const where = a.ffmpegDir === null ? t('on PATH') : t('in this folder');
    if (tools.ffprobe === null && tools.ffmpeg === null) {
      return t('FFmpeg was not found {where}.', { where });
    }
    const found = [tools.ffprobe && 'ffprobe', tools.ffmpeg && 'ffmpeg'].filter(Boolean);
    const missing = [!tools.ffprobe && 'ffprobe', !tools.ffmpeg && 'ffmpeg'].filter(Boolean);
    const version = (tools.ffmpeg ?? tools.ffprobe)?.version;
    return (
      t('Found {found}{version}', {
        found: found.join(t(' and ')),
        version: version ? ` (${version})` : '',
      }) +
      (missing.length > 0
        ? t('; {missing} was not found {where}.', { missing: missing.join(t(' and ')), where })
        : '.')
    );
  });

  onMount(() => {
    void check();
  });
</script>

<section class="card" aria-labelledby="advanced-title">
  <h3 id="advanced-title">{t('Advanced')}</h3>
  <Field
    id="advanced-engine"
    label={t('Torrent engine')}
    path="advanced.engine"
    help={view.engineOverride === null
      ? t(
          "Automatic uses TorrentPlayer's streaming engine for every source; librqbit resolves magnet metadata only.",
        )
      : t('The TORRENTPLAYER_ENGINE environment variable ({value}) overrides this setting.', {
          value: view.engineOverride,
        })}
  >
    <select
      id="advanced-engine"
      value={a.engine}
      aria-describedby="advanced-engine-help"
      onchange={(e: Event) => {
        update('advanced.engine', (e.currentTarget as HTMLSelectElement).value);
      }}
    >
      <option value="auto">{t('Automatic')}</option>
      <option value="swarm">{t('TorrentPlayer engine (torrentplayer-swarm)')}</option>
      <option value="rqbit">{t('librqbit')}</option>
    </select>
  </Field>
  <Field
    id="advanced-debug"
    label={t('Debug overlay key')}
    path="advanced.debugOverlay"
    help={t('Press D during playback to show stream statistics.')}
  >
    <Toggle
      id="advanced-debug"
      checked={a.debugOverlay}
      describedby="advanced-debug-help"
      onchange={(v) => {
        update('advanced.debugOverlay', v);
      }}
    />
  </Field>
  <Field
    id="advanced-log"
    label={t('Log detail')}
    path="advanced.logLevel"
    help={view.logLevelOverride
      ? t('The RUST_LOG environment variable overrides this setting.')
      : t('Applies immediately. Logs never contain passwords or keys.')}
  >
    <select
      id="advanced-log"
      value={a.logLevel}
      disabled={view.logLevelOverride}
      aria-describedby="advanced-log-help"
      onchange={(e: Event) => {
        update('advanced.logLevel', (e.currentTarget as HTMLSelectElement).value);
      }}
    >
      <option value="error">{t('Errors only')}</option>
      <option value="warn">{t('Warnings')}</option>
      <option value="info">{t('Normal')}</option>
      <option value="debug">{t('Detailed')}</option>
      <option value="trace">{t('Everything')}</option>
    </select>
  </Field>
  <Field
    id="advanced-ffmpeg"
    label={t('FFmpeg folder')}
    path="advanced.ffmpegDir"
    help={t(
      'Optional. With FFmpeg installed, TorrentPlayer finds the length of videos whose header does not give it (so buffering works for them) and shows previews on the seek bar. It reads only what is already downloaded. Empty: look on PATH.',
    )}
    error={errors['advanced.ffmpegDir']}
  >
    <div class="folder">
      <input
        id="advanced-ffmpeg"
        class="wide"
        type="text"
        spellcheck="false"
        autocomplete="off"
        placeholder={t('On PATH')}
        readonly
        value={a.ffmpegDir ?? ''}
        aria-describedby="advanced-ffmpeg-help advanced-ffmpeg-status"
        aria-invalid={errors['advanced.ffmpegDir'] !== undefined}
      />
      <p class="status" id="advanced-ffmpeg-status" aria-live="polite">{toolsSummary}</p>
      <div class="folder-actions">
        <button type="button" disabled={picking} onclick={() => void pickFolder()}>
          {picking ? t('Choosing…') : t('Choose folder…')}
        </button>
        {#if a.ffmpegDir !== null}
          <button
            type="button"
            onclick={() => {
              usePath();
            }}>{t('Use PATH')}</button
          >
        {/if}
        <button type="button" disabled={checking} onclick={() => void check()}>
          {checking ? t('Checking…') : t('Check again')}
        </button>
      </div>
    </div>
  </Field>
</section>

<style>
  .folder {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: 0.4rem;
  }

  .folder-actions {
    display: flex;
    gap: 0.4rem;
  }

  .status {
    margin: 0;
    color: var(--text-muted);
    font-size: 0.85rem;
    text-align: right;
  }
</style>
