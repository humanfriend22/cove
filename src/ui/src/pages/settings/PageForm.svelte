<script lang="ts" module>
  export const BACK = {
    path: '/settings/pages',
    label: 'Add a page',
    phoneLabel: 'Pages',
  } as const;
</script>

<script lang="ts">
  import { untrack } from 'svelte';
  import { toSlug } from '#protocol/address.ts';
  import type { PageInfo, PageValues } from '#protocol/browser.ts';
  import DeleteButton from '../../components/DeleteButton.svelte';
  import Field from '../../components/Field.svelte';
  import IconPicker from '../../components/IconPicker.svelte';
  import SwitchField from '../../components/SwitchField.svelte';
  import { request } from '../../data/connection.svelte.ts';
  import { router } from '../../router.ts';
  import PanelForm from './PanelForm.svelte';

  interface Props {
    title: string;
    subtitle?: string;
    // Left out for a new page
    saved?: PageInfo;
    onsave: (values: PageValues) => Promise<void>;
  }
  const { title, subtitle, saved, onsave }: Props = $props();

  const formId = $props.id();

  // The form starts with what is saved, and then belongs to the user
  const start = untrack(() => saved);
  let label = $state(start?.label ?? '');
  let icon = $state(start?.icon ?? null);
  let address = $state(start?.slug ? `/${start.slug}` : '');
  let inSidebar = $state(start?.inSidebar ?? true);

  const save = () =>
    onsave({ label, icon, slug: address.trim().replace(/^\//, '') || null, inSidebar });

  async function remove(id: string) {
    await request('page.delete', { id });
    await router.navigate(BACK.path);
  }
</script>

<PanelForm {title} {subtitle} back={BACK} onsave={save}>
  <Field for="{formId}-name" label="Name">
    <input id="{formId}-name" type="text" autocomplete="off" required bind:value={label} />
  </Field>
  <Field for="{formId}-icon" label="Icon">
    <IconPicker id="{formId}-icon" bind:value={icon} />
  </Field>
  <Field for="{formId}-address" label="Address" hint="Made from the name unless you set one.">
    <input
      id="{formId}-address"
      type="text"
      autocomplete="off"
      autocapitalize="none"
      spellcheck="false"
      placeholder="/{toSlug(label)}"
      bind:value={address}
    />
  </Field>
  <SwitchField label="Show in the sidebar" bind:checked={inSidebar} />
  {#if saved}
    <DeleteButton
      what="page"
      name={saved.label}
      effects={[]}
      kept="Collections and their records stay."
      ondelete={() => remove(saved.id)}
    />
  {/if}
</PanelForm>
