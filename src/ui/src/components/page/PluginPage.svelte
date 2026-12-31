<!-- A page made by a plugin. Its file draws everything, so nothing goes around it -->
<script lang="ts">
  import { cove } from '../../data/cove.svelte.ts';
  import { describePluginProblem } from '../../data/plugins.svelte.ts';
  import { buildProps, checkSettings, findPluginPage } from '../../data/widgets.svelte.ts';
  import { setStatusSetter } from '#sdk/client/status.svelte.ts';
  import Empty from '../Empty.svelte';

  interface Props {
    id: string;
    plugin: string;
    type: string;
    settings: Record<string, unknown>;
  }
  const { id, plugin, type, settings }: Props = $props();

  const pluginProblem = $derived(describePluginProblem(plugin));
  const file = $derived(findPluginPage(plugin, type));
  const PageContent = $derived(file?.default);
  const pageProps = $derived(file && buildProps(file.page, () => settings));
  const { isLoading, missing } = $derived(
    file ? checkSettings(file.page, settings) : { isLoading: file === undefined, missing: undefined },
  );

  // Set while the page is stopped by an error
  let retry: (() => void) | undefined;

  // The error may have come from a setting, or from a service that was not set up
  $effect(() => {
    void [settings, cove.services];
    const reset = retry;
    retry = undefined;
    reset?.();
  });

  // A widget in the page can use useStatus, but there is no title bar to show it in
  setStatusSetter(() => {});
</script>

{#snippet failed()}
  <Empty title="This page could not be loaded" />
{/snippet}

{#if pluginProblem}
  <Empty title={pluginProblem.text} {...pluginProblem.action && { action: pluginProblem.action }} />
{:else if missing}
  <Empty title={missing} action={{ label: 'Page settings', path: `/cove/settings/pages/${id}` }} />
{:else if PageContent && !isLoading}
  <svelte:boundary
    {failed}
    onerror={(error, reset) => {
      console.error(error);
      retry = reset;
    }}
  >
    <PageContent {...pageProps} />
  </svelte:boundary>
{:else if file === null}
  {@render failed()}
{/if}
