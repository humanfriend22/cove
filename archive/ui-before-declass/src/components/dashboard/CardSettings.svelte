<script lang="ts">
  import { untrack } from 'svelte';
  import type { WidgetInfo } from '#protocol/browser.ts';
  import { dropEmpty, fillIn, type SettingValues } from '../../data/settings.ts';
  import { findWidget } from '../../data/widgets.svelte.ts';
  import Field from '../Field.svelte';
  import SettingsForm from '../SettingsForm.svelte';

  interface Props {
    info: WidgetInfo;
    onchange: (changes: Partial<WidgetInfo>) => void;
  }
  const { info, onchange }: Props = $props();

  const formId = $props.id();
  const widget = $derived(findWidget(info)?.widget);

  // Undefined until the user changes one. Kept here because the card has no empty settings, and an
  // input the user clears would get its default back
  let typed = $state.raw<SettingValues>();
  const start = $derived(
    fillIn(
      widget?.settings ?? {},
      untrack(() => info.settings),
    ),
  );

  function change(values: SettingValues) {
    typed = values;
    onchange({ settings: dropEmpty(values) });
  }
</script>

<Field for="{formId}-label" label="Label" optional>
  <input
    id="{formId}-label"
    type="text"
    autocomplete="off"
    placeholder={widget?.label}
    value={info.label ?? ''}
    oninput={event => onchange({ label: event.currentTarget.value || null })}
  />
</Field>
{#if widget && info.plugin}
  <SettingsForm
    definitions={widget.settings}
    plugin={info.plugin}
    bind:values={() => typed ?? start, change}
  />
{/if}
