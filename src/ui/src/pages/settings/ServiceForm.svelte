<script lang="ts" module>
  export const BACK = {
    path: '/cove/settings/services',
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
  import { request } from '../../data/cove.svelte.ts';
  import { dropEmpty, fillIn } from '../../data/settings.ts';
  import { router } from '../../router.ts';
  import PanelForm from './PanelForm.svelte';

  interface Props {
    title: string;
    subtitle?: string | undefined;
    plugin: string;
    type: string;
    // Null when its plugin is not installed, and then it can only be deleted
    definition: ServiceDetails['definition'];
    // Left out for a new service
    saved?: ServiceDetails & { id: string };
    state?: ServiceState | undefined;
  }
  const { title, subtitle, plugin, type, definition, saved, state: status }: Props = $props();

  const formId = $props.id();
  const definitions = $derived(definition?.settings ?? {});

  // The form starts with what is saved, and then belongs to the user
  let label = $state(untrack(() => saved?.label ?? ''));
  let values = $state(untrack(() => fillIn(definitions, saved?.settings ?? {})));
  let secrets = $state<ServiceValues['secrets']>({});

  const needsAttention = $derived(status && !['working', 'starting'].includes(status.status));
  const triesAgain = $derived(status && ['failing', 'crashed'].includes(status.status));

  // Waiting and off are not coloured, since nothing is wrong with this service itself
  const resolveColor = ({ status }: ServiceState) =>
    status === 'warning' ? 'warning' : ['waiting', 'off'].includes(status) ? '' : 'error';

  const saveService = () =>
    request('service.save', {
      ...(saved && { id: saved.id }),
      plugin,
      type,
      label,
      settings: dropEmpty($state.snapshot(values)),
      secrets,
    });

  async function deleteService(id: string) {
    await request('service.delete', { id });
    await router.navigate(BACK.path);
  }
</script>

<PanelForm {title} {subtitle} back={BACK} disabled={!definition} onsave={saveService}>
  {#if status && needsAttention}
    <div class="box {resolveColor(status)}" role="status">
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
      canCreate
      invalid={status?.setting}
    />
  {/if}
  {#if saved}
    <DeleteButton
      what="service"
      name={saved.label}
      effects={[
        ...saved.dependents.map(name => `${name} stops working`),
        ...saved.uses.map(({ by, label }) => `${by === 'page' ? `The page ${label}` : label} uses it`),
      ]}
      kept="Records it saved stay in your collections."
      ondelete={() => deleteService(saved.id)}
    />
  {/if}
</PanelForm>
