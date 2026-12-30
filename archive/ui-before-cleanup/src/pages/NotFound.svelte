<script lang="ts">
  import type { RouteProps } from 'sv-router';
  import Empty from '../components/Empty.svelte';

  const { route }: RouteProps = $props();
</script>

<Empty
  title="There is no page at {route.pathname}"
  text="It may have been renamed or deleted."
  action={{ label: 'Go to the first page', path: '/' }}
/>
