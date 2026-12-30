<script lang="ts">
  import RightSidebar from '../../components/RightSidebar.svelte';
  import { BACK } from './ServiceForm.svelte';

  const { text }: { text: string } = $props();
</script>

<RightSidebar title="Service" back={BACK}>
  <p>{text}</p>
</RightSidebar>

<style>
  @layer cove {
    p {
      padding: 1rem;
    }
  }
</style>
