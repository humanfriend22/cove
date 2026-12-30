<script lang="ts">
  import Confirm from './Confirm.svelte';

  interface Props {
    // Such as "service"
    what: string;
    name: string;
    // What stops working, or uses it
    effects: string[];
    kept: string;
    ondelete: () => Promise<void>;
  }
  const { what, name, effects, kept, ondelete }: Props = $props();

  let isAsking = $state(false);
</script>

{#if isAsking}
  <Confirm
    question="Delete {name}?"
    {effects}
    {kept}
    onkeep={() => (isAsking = false)}
    {ondelete}
  />
{:else}
  <div>
    <button type="button" class="danger ask" onclick={() => (isAsking = true)}>
      Delete {what}
    </button>
    <p class="kept muted small">{kept}</p>
  </div>
{/if}

<style>
  .ask {
    width: 100%;
  }
</style>
