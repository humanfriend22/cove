<script lang="ts">
  import RightSidebar from '../../components/RightSidebar.svelte';
  import { BACK } from './ServiceForm.svelte';

  const { text }: { text: string } = $props();
</script>

<RightSidebar title="Service" back={BACK}>
  <p class="panel-message">{text}</p>
</RightSidebar>
