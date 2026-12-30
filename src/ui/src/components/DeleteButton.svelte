<script lang="ts">
  import Confirm from './Confirm.svelte';

  interface Props {
    // Such as "service"
    what: string;
    action?: string;
    name: string;
    // What stops working, or uses it
    effects: string[];
    kept: string;
    ondelete: () => Promise<void>;
  }
  const { what, action = 'Delete', name, effects, kept, ondelete }: Props = $props();

  let isAsking = $state(false);
</script>

{#if isAsking}
  <Confirm
    question="{action} {name}?"
    {action}
    {effects}
    {kept}
    onkeep={() => (isAsking = false)}
    {ondelete}
  />
{:else}
  <div>
    <button type="button" class="danger" onclick={() => (isAsking = true)}>{action} {what}</button>
    <p class="kept muted small">{kept}</p>
  </div>
{/if}

<style>
  button {
    width: 100%;
  }
</style>
