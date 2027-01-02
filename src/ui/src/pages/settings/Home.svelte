<script lang="ts" module>
  // Where this tab keeps the address of the last open category, until it is closed
  export const LAST_CATEGORY_KEY = 'cove.settings.category';
</script>

<script lang="ts">
  import { router } from '../../router.ts';

  $effect(() => {
    const path = (sessionStorage.getItem(LAST_CATEGORY_KEY) ?? '/cove/settings/theme') as '/cove/settings/theme';
    // Replaced, or Back would lead here and forward again
    void router.navigate(path, { search: location.search, replace: true });
  });
</script>
