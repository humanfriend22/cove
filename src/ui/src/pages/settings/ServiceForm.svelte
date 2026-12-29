<script lang="ts" module>
  export const BACK = {
    path: '/settings/services',
    label: 'Add a service',
    phoneLabel: 'Services',
  } as const;
</script>

<script lang="ts">
  import { untrack } from 'svelte';
  import type { ServiceDetails, ServiceValues } from '#protocol/browser.ts';
  import type { ServiceState } from '#protocol/plugin.ts';
  import DeleteButton from '../../components/DeleteButton.svelte';
  import Field from '../../components/Field.svelte';
  import SettingsForm from '../../components/SettingsForm.svelte';
  import { request } from '../../data/connection.svelte.ts';
  import { dropEmpty, fillIn } from '../../data/settings.ts';
  import { router } from '../../router.ts';
  import PanelForm from './PanelForm.svelte';

  interface Props {
    title: string;
    subtitle?: string | undefined;
    plugin: string;
    // Null when its plugin is not installed, and then it can only be deleted
    definition: ServiceDetails['definition'];
    // Left out for a new service
    saved?: ServiceDetails & { id: string };
    state?: ServiceState | undefined;
    onsave: (values: ServiceValues) => Promise<void>;
  }
  const { title, subtitle, plugin, definition, saved, state: status, onsave }: Props = $props();

  const formId = $props.id();
  const definitions = $derived(definition?.settings ?? {});

  // The form starts with what is saved, and then belongs to the user
  let label = $state(untrack(() => saved?.label ?? ''));
  let values = $state(untrack(() => fillIn(definitions, saved?.settings ?? {})));
  let secrets = $state<ServiceValues['secrets']>({});

  const needsAttention = $derived(status && !['working', 'starting'].includes(status.status));
  const triesAgain = $derived(status && ['failing', 'crashed'].includes(status.status));

  const save = () => onsave({ label, settings: dropEmpty($state.snapshot(values)), secrets });

  async function remove(id: string) {
    await request('service.delete', { id });
    await router.navigate(BACK.path);
  }
</script>

<PanelForm {title} {subtitle} back={BACK} disabled={!definition} onsave={save}>
  {#if status && needsAttention}
    <div class={['problem', status.status]} role="status">
      {#if status.message}<p>{status.message}</p>{/if}
      {#if status.details}<p>{status.details}</p>{/if}
      {#if triesAgain}<p>Cove tries again by itself, so there may be nothing to fix.</p>{/if}
    </div>
  {/if}
  {#if definition}
    <Field for="{formId}-name" label="Name">
      <input id="{formId}-name" type="text" autocomplete="off" required bind:value={label} />
    </Field>
    <SettingsForm
      {definitions}
      {plugin}
      bind:values
      bind:secrets
      savedSecrets={saved?.savedSecrets ?? []}
      service={saved?.id}
      invalid={status?.setting}
    />
  {/if}
  {#if saved}
    <DeleteButton
      what="service"
      name={saved.label}
      effects={[
        ...saved.dependents.map(name => `${name} stops working`),
        ...saved.widgets.map(name => `${name} uses it`),
      ]}
      kept="Records it saved stay in your collections."
      ondelete={() => remove(saved.id)}
    />
  {/if}
</PanelForm>

<style>
  @layer cove {
    .problem {
      padding: 0.625rem 0.75rem;
      border: 1px solid var(--destructive);
      border-radius: var(--radius);
      color: var(--destructive);
    }

    /* Nothing is wrong with this service itself */
    .waiting,
    .off {
      border-color: var(--input);
      color: inherit;
    }

    .warning {
      border-color: var(--warning);
      color: var(--warning);
    }
  }
</style>
