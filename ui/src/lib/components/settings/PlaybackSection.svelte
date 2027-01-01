<!-- SPDX-License-Identifier: MIT OR Apache-2.0 -->
<script lang="ts">
  import { t } from '../../i18n.svelte';
  import type { Settings } from '../../ipc';
  import Field from './Field.svelte';
  import Toggle from './Toggle.svelte';

  interface Props {
    settings: Settings;
    errors: Record<string, string>;
    update: (path: string, value: unknown) => void;
  }

  let { settings, errors, update }: Props = $props();

  const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];
  const p = $derived(settings.playback);
  const speeds = $derived(
    SPEEDS.includes(p.defaultSpeed) ? SPEEDS : [...SPEEDS, p.defaultSpeed].sort((a, b) => a - b),
  );
</script>

<section class="card" aria-labelledby="playback-title">
  <h3 id="playback-title">{t('Playback')}</h3>
  <Field
    id="playback-speed"
    label={t('Default speed')}
    path="playback.defaultSpeed"
    help={t('The speed new videos and tracks start at.')}
    error={errors['playback.defaultSpeed']}
  >
    <select
      id="playback-speed"
      value={p.defaultSpeed}
      onchange={(e: Event) => {
        update('playback.defaultSpeed', Number((e.currentTarget as HTMLSelectElement).value));
      }}
    >
      {#each speeds as speed (speed)}
        <option value={speed}>{speed}×</option>
      {/each}
    </select>
  </Field>
  <Field
    id="playback-resume"
    label={t('Resume where I left off')}
    path="playback.resumePosition"
    help={t('Reopening a video or track continues from the last position.')}
  >
    <Toggle
      id="playback-resume"
      checked={p.resumePosition}
      describedby="playback-resume-help"
      onchange={(v) => {
        update('playback.resumePosition', v);
      }}
    />
  </Field>
  <Field
    id="playback-subtitles"
    label={t('Show subtitles automatically')}
    path="playback.subtitlesByDefault"
    help={t(
      'Turns on subtitles in your system language when a video has them. C turns subtitles on or off while watching.',
    )}
  >
    <Toggle
      id="playback-subtitles"
      checked={p.subtitlesByDefault}
      describedby="playback-subtitles-help"
      onchange={(v) => {
        update('playback.subtitlesByDefault', v);
      }}
    />
  </Field>
  <Field
    id="playback-thumbnails"
    label={t('Seek bar previews')}
    path="playback.seekThumbnails"
    help={t(
      'Shows a frame of the video where you point at the seek bar, for the parts already downloaded. Needs FFmpeg (Advanced).',
    )}
  >
    <Toggle
      id="playback-thumbnails"
      checked={p.seekThumbnails}
      describedby="playback-thumbnails-help"
      onchange={(v) => {
        update('playback.seekThumbnails', v);
      }}
    />
  </Field>
  <!-- Hardware decoding (playback.hardwareDecoding) is hidden: no player applies it yet. -->
</section>
