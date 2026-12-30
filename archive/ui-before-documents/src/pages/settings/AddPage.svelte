<script lang="ts">
  import AddItem from '../../components/AddItem.svelte';
  import AddPanel from './AddPanel.svelte';
</script>

<AddPanel title="Add a page" path="/settings/pages">
  <h3 class="subheading">Your own</h3>
  <AddItem path="/settings/pages/new/dashboard" label="Dashboard" text="A grid of cards" />
</AddPanel>
