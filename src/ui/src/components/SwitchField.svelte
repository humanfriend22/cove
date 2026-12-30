<script lang="ts">
  import { Switch } from 'bits-ui';

  interface Props {
    label: string;
    checked: boolean;
  }
  let { label, checked = $bindable() }: Props = $props();

  const id = $props.id();
</script>

<label class="switch-field" for={id}>
  {label}
  <Switch.Root {id} bind:checked><Switch.Thumb /></Switch.Root>
</label>

<style>
  .switch-field {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }
</style>
