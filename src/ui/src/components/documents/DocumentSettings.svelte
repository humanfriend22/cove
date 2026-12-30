<script lang="ts">
  import { useEditorDerivedValue } from 'prosekit/svelte';
  import type { DocumentOptions } from '#protocol/browser.ts';
  import type { DocumentEditor } from '../../data/editor.ts';
  import { FONT_CHOICES } from '../../data/fonts.ts';
  import { leastColumns } from '../../data/grid.ts';
  import Field from '../Field.svelte';
  import Select from '../Select.svelte';
  import SwitchField from '../SwitchField.svelte';

  interface Props {
    options: DocumentOptions;
    onchange: (changes: Partial<DocumentOptions>) => void;
  }
  const { options, onchange }: Props = $props();

  const id = $props.id();
  const WIDTHS = [12, 16, 20, 24, 28, 32];
  const least = useEditorDerivedValue((current: DocumentEditor) => leastColumns(current.state.doc));
  // Also one that was set in another way
  const widths = $derived(
    [...new Set([...WIDTHS, options.columns])]
      .filter(columns => columns >= $least || columns === options.columns)
      .toSorted((a, b) => a - b)
      .map(columns => ({ value: String(columns), label: `${columns} columns` })),
  );
</script>

<Field for="{id}-mode" label="Text">
  <Select
    id="{id}-mode"
    label="Text"
    value={options.mode}
    options={[
      { value: 'docs', label: 'Formatted, like Google Docs' },
      { value: 'markdown', label: 'Markdown' },
    ]}
    onchange={mode => onchange({ mode: mode === 'markdown' ? 'markdown' : 'docs' })}
  />
</Field>
<Field for="{id}-font" label="Font">
  <Select
    id="{id}-font"
    label="Font"
    value={options.font ?? 'system'}
    options={[{ value: 'system', label: 'Same as Cove' }, ...FONT_CHOICES]}
    onchange={font => onchange({ font: !font || font === 'system' ? null : font })}
  />
</Field>
<Field for="{id}-width" label="Width">
  <Select
    id="{id}-width"
    label="Width"
    value={String(options.columns)}
    options={widths}
    onchange={columns => columns && onchange({ columns: Number(columns) })}
  />
</Field>
<SwitchField
  label="Drop widgets inside paragraphs"
  bind:checked={() => options.breakText, breakText => onchange({ breakText })}
/>
<SwitchField
  label="Open ready to edit"
  bind:checked={() => options.openInEdit, openInEdit => onchange({ openInEdit })}
/>
