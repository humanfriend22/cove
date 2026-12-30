<script lang="ts">
  import type { LayoutProps } from 'sv-router';
  import Empty from '../../components/Empty.svelte';
  import { cove } from '../../data/connection.svelte.ts';
  import { describeState, sortByProblem } from '../../data/problems.ts';
  import ListAndPanel from './ListAndPanel.svelte';

  const { children, route }: LayoutProps = $props();

  const PATH = '/settings/services';
  const services = $derived(sortByProblem(cove.services));
</script>

{#snippet list()}
  {#if services.length}
    <ul>
      {#each services as { id, label, plugin, type, state } (id)}
        {const { tag, color, message } = $derived(describeState(state))}
        <li>
          <a
            href="{PATH}/{id}"
            aria-current={route.pathname === `${PATH}/${id}` ? 'page' : undefined}
            style:--color="var({color})"
          >
            <span class="dot"></span>
            <span class="name">
              <strong>{label}</strong>
              <small>{plugin.label} {type.label}</small>
            </span>
            <span class="state">
              <span class={{ colored: state.status !== 'working' }}>{tag}</span>
              {#if message}<small>{message}</small>{/if}
            </span>
          </a>
        </li>
      {/each}
    </ul>
  {:else if cove.loaded}
    <Empty
      title="Cove has no services yet"
      text="A service connects Cove to something, such as an account or a server."
    />
  {/if}
{/snippet}

<ListAndPanel path={PATH} pathname={route.pathname} add="Add a service" {list} {children} />

<style>
  @layer cove {
    a {
      min-height: 3.75rem;
    }

    .dot {
      flex: none;
      width: 0.5rem;
      height: 0.5rem;
      border-radius: 50%;
      background: var(--color);
    }

    .name {
      flex: 1;
      min-width: 0;
    }

    .state {
      max-width: 60%;
      text-align: right;
    }

    .colored {
      color: var(--color);
    }
  }
</style>
