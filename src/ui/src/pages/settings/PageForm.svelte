<script lang="ts" module>
  export const BACK = {
    path: '/cove/settings/pages',
    label: 'Add a page',
    phoneLabel: 'Pages',
  } as const;
</script>

<script lang="ts">
  import type { PageDefinition } from '@cove/sdk/client';
  import { untrack } from 'svelte';
  import { toSlug } from '#protocol/address.ts';
  import type { PageInfo } from '#protocol/browser.ts';
  import DeleteButton from '../../components/DeleteButton.svelte';
  import Field from '../../components/Field.svelte';
  import IconPicker from '../../components/IconPicker.svelte';
  import SettingsForm from '../../components/SettingsForm.svelte';
  import SwitchField from '../../components/SwitchField.svelte';
  import { request } from '../../data/cove.svelte.ts';
  import { findPlugin } from '../../data/plugins.svelte.ts';
  import { dropEmpty, fillIn } from '../../data/settings.ts';
  import { router } from '../../router.ts';
  import PanelForm from './PanelForm.svelte';

  interface Props {
    // Left out for a new page
    saved?: PageInfo;
    // These are left out for a dashboard
    plugin?: string | null;
    type?: string | null;
    // Also left out while the plugin is off or not installed, and then the settings stay as they are
    definition?: PageDefinition | undefined;
  }
  const { saved, plugin = null, type = null, definition }: Props = $props();

  const formId = $props.id();

  // The form starts with what is saved, and then belongs to the user
  const start = untrack(() => saved);
  let label = $state(untrack(() => saved?.label ?? definition?.label ?? ''));
  let icon = $state(untrack(() => (saved ? saved.icon : (definition?.icon ?? null))));
  let address = $state(start?.slug ? `/${start.slug}` : '');
  let inSidebar = $state(start?.inSidebar ?? true);
  let values = $state(untrack(() => fillIn(definition?.settings ?? {}, saved?.settings ?? {})));

  const kind = $derived(plugin === null ? 'Dashboard' : (findPlugin(plugin)?.label ?? plugin));

  const savePage = () =>
    request('page.save', {
      ...(saved && { id: saved.id }),
      label,
      icon,
      slug: address.trim().replace(/^\//, '') || null,
      inSidebar,
      plugin,
      type,
      settings: definition ? dropEmpty($state.snapshot(values)) : (saved?.settings ?? {}),
    });

  async function deletePage(id: string) {
    await request('page.delete', { id });
    await router.navigate(BACK.path);
  }
</script>

<PanelForm
  title={saved?.label ?? definition?.label ?? kind}
  subtitle={saved || definition ? kind : undefined}
  back={BACK}
  onsave={savePage}
>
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
  {#if definition}
    <SettingsForm definitions={definition.settings} {plugin} bind:values canCreate />
  {/if}
  {#if saved}
    <DeleteButton
      what="page"
      name={saved.label}
      effects={[]}
      kept="Collections and their records stay."
      ondelete={() => deletePage(saved.id)}
    />
  {/if}
</PanelForm>
