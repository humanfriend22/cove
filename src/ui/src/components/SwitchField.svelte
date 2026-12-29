<script lang="ts">
  import { Switch } from 'bits-ui';

  interface Props {
    label: string;
    checked: boolean;
  }
  let { label, checked = $bindable() }: Props = $props();

  const id = $props.id();
</script>

<label for={id}>
  {label}
  <Switch.Root {id} bind:checked><Switch.Thumb /></Switch.Root>
</label>

<style>
  @layer cove {
    label {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      min-height: 2rem;
      color: var(--heading);
      font-weight: 500;
      cursor: pointer;
    }

    label::first-letter {
      text-transform: uppercase;
    }
  }
</style>
