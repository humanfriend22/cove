<script lang="ts">
  import { router } from '../../router.ts';

  $effect(() => {
    // Replaced, or Back would lead here and forward again
    void router.navigate('/cove/settings/services', { search: location.search, replace: true });
  });
</script>
