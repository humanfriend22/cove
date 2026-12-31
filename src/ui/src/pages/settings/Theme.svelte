<script lang="ts" module>
  import baseCss from '../../theme.css?raw';

  const files = import.meta.glob<string>('../../themes/*.css', {
    query: '?raw',
    import: 'default',
    eager: true,
  });

  function findRoot(rules: CSSRuleList): string | undefined {
    for (const rule of rules) {
      if (rule instanceof CSSStyleRule && rule.selectorText === ':root') return rule.style.cssText;
      const found = rule instanceof CSSLayerBlockRule && findRoot(rule.cssRules);
      if (found) return found;
    }
  }

  function readVariables(css: string) {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    return findRoot(sheet.cssRules) ?? '';
  }

  const base = readVariables(baseCss);
  const PREVIEWS = Object.entries(THEMES).map(([name, label]) => ({
    name,
    label,
    // What a theme leaves out comes from theme.css, as on the page
    style: `${base} ${readVariables(files[`../../themes/${name}.css`] ?? '')}`,
  }));
</script>

<script lang="ts">
  import { THEMES } from '#protocol/browser.ts';
  import Field from '../../components/Field.svelte';
  import Icon from '../../components/Icon.svelte';
  import Select from '../../components/Select.svelte';
  import { cove, request } from '../../data/cove.svelte.ts';
  import { COVE_FONTS } from '../../data/fonts.ts';
  import { changeRoot, readRoot } from '../../data/rootCss.ts';
  import { hasTheme, styles, tryOut } from '../../data/styles.svelte.ts';
  import { Task } from '../../data/task.svelte.ts';
  import {
    COLOR_NAMES,
    COLORS,
    type ColorName,
    type Colors,
    CORNERS,
    dropColor,
    pickColor,
  } from '../../data/themeOptions.ts';

  const id = $props.id();
  const task = new Task();

  const COLOR_FIELDS = COLOR_NAMES.map(name => ({ name, ...COLORS[name] }));

  const css = $derived(cove.theme?.css ?? '');
  const own = $derived(readRoot(css));

  // What is typed and not saved yet
  let draft = $state<string>();

  // As the page shows them, since a theme can write a color in any way
  const colors = $derived.by((): Colors => {
    void styles.version;
    const context = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!;
    const probe = document.body.appendChild(document.createElement('i'));
    const read = (name: ColorName) => {
      probe.style.color = `var(${COLORS[name].property})`;
      context.fillStyle = getComputedStyle(probe).color;
      context.fillRect(0, 0, 1, 1);
      const parts = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);
      return `#${parts.map(part => part.toString(16).padStart(2, '0')).join('')}`;
    };
    const found = Object.fromEntries(COLOR_NAMES.map(name => [name, read(name)])) as Colors;
    probe.remove();
    return found;
  });

  function change(changes: Record<string, string | null>) {
    // The box may hold more than what is saved, and keeps it
    if (draft !== undefined) draft = changeRoot(draft, changes);
    void task.run(() => request('theme.update', { css: changeRoot(css, changes) }));
  }

  // Also one that the user typed
  const choicesFor = (property: string, choices: { value: string; label: string }[]) => [
    { value: '', label: 'From the theme' },
    ...choices,
    ...(own[property] && !choices.some(({ value }) => value === own[property])
      ? [{ value: own[property], label: 'Your own' }]
      : []),
  ];

  const saveCss = () =>
    task.run(async () => {
      await request('theme.update', { css: draft ?? css });
      draft = undefined;
    });
</script>

{#snippet choice(property: string, label: string, choices: { value: string; label: string }[])}
  <Field for="{id}{property}" {label}>
    <Select
      id="{id}{property}"
      {label}
      value={own[property] ?? ''}
      options={choicesFor(property, choices)}
      onchange={value => change({ [property]: value ?? null })}
    />
  </Field>
{/snippet}

<div class="theme-page">
  {#if !hasTheme()}
    <p class="box warning">
      Your theme and CSS are left out, because the address had ?safe-theme. What you change here is
      saved, and shows after opening Cove without it.
    </p>
  {/if}
  {#if task.error}<p class="error" role="alert">{task.error}</p>{/if}

  <div class="themes" role="group" aria-label="Theme">
    {#each PREVIEWS as { name, label, style } (name)}
      <button
        type="button"
        class="theme"
        aria-pressed={cove.theme?.name === name}
        onclick={() => task.run(() => request('theme.update', { name }))}
      >
        <span class="preview" {style} aria-hidden="true">
          <span class="bar"></span>
          <span class="sheet"><i class="title"></i><i></i><i></i></span>
          <span class="sheet"><b></b></span>
        </span>
        {label}
      </button>
    {/each}
  </div>

  <div class="theme-options">
    {@render choice('--font', 'Font', COVE_FONTS)}
    {@render choice('--radius', 'Corners', CORNERS)}
    {#each COLOR_FIELDS as { name, label, property } (name)}
      <Field for="{id}{property}" {label}>
        <div class="color">
          <input
            id="{id}{property}"
            type="color"
            value={colors[name]}
            oninput={({ currentTarget }) => tryOut(pickColor(name, currentTarget.value, colors))}
            onchange={({ currentTarget }) => change(pickColor(name, currentTarget.value, colors))}
          />
          {#if own[property]}
            <button
              type="button"
              aria-label="{label}: back to the theme's"
              title="Back to the theme's"
              onclick={() => change(dropColor(name, own))}
            >
              <Icon name="undo-2" size={16} />
            </button>
          {/if}
        </div>
      </Field>
    {/each}
  </div>

  <details class="your-css">
    <summary>
      <Icon name="chevron-right" size={16} />
      <strong>Your CSS</strong>
      <span class="muted small">{css.trim() ? 'In use' : 'None'}</span>
    </summary>
    <form
      onsubmit={event => {
        event.preventDefault();
        void saveCss();
      }}
    >
      <label class="muted small" for="{id}-css">
        Added on top of whichever theme you pick. The options above write here too. If it breaks a
        page, add ?safe-theme to the address.
      </label>
      <textarea
        id="{id}-css"
        spellcheck="false"
        autocapitalize="none"
        placeholder={':root { --radius: 0 }'}
        bind:value={() => draft ?? css, value => (draft = value === css ? undefined : value)}
      ></textarea>
      <button type="submit" disabled={task.isBusy || draft === undefined}>Save</button>
    </form>
  </details>
</div>

<style>
  .theme-page {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
    min-height: 0;
    overflow-y: auto;
  }

  .theme-page > * {
    flex: none;
  }

  .themes,
  .theme-options {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(13.75rem, 100%), 1fr));
  }

  .theme-options {
    grid-template-columns: repeat(auto-fill, minmax(min(11rem, 100%), 1fr));
  }

  .theme {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    height: auto;
  }

  .preview {
    display: flex;
    gap: 0.5rem;
    height: 8.5rem;
  }

  .bar {
    width: 0.625rem;
  }

  .sheet {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .sheet i {
    width: 80%;
    height: 0.25rem;
  }

  .sheet i:nth-child(2) {
    width: 100%;
  }

  .sheet .title {
    width: 60%;
    height: 0.375rem;
  }

  .sheet b {
    height: 1rem;
    margin-top: auto;
  }

  .color {
    display: flex;
    gap: 0.5rem;
  }

  .color input {
    flex: 1;
    min-width: 0;
  }

  summary {
    display: flex;
    align-items: center;
    cursor: pointer;
    list-style: none;
  }

  summary::-webkit-details-marker {
    display: none;
  }

  summary strong {
    flex: 1;
  }

  form {
    display: flex;
    flex-direction: column;
  }

  textarea {
    height: 12.5rem;
    resize: vertical;
  }

  form button {
    align-self: flex-end;
  }

  @media (max-width: 48rem) {
    .themes,
    .theme-options {
      grid-template-columns: 1fr 1fr;
    }
  }
</style>
