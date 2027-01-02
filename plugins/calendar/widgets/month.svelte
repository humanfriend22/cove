<script module lang="ts">
  import { defineWidget, useStatus, type Props } from '@cove/sdk/client';
  import { longSetting, showSetting } from '../shapes.ts';

  export const widget = defineWidget({
    label: 'Month',
    size: { default: ['24rem', '22rem'], min: ['15rem', '20rem'] },
    settings: { show: showSetting, long: longSetting },
  });
</script>

<script lang="ts">
  import Month from '../components/Month.svelte';
  import { describeMonth, readToday } from '../days.ts';
  import { readItems } from '../items.ts';

  const { show, long }: Props<typeof widget> = $props();

  const today = $derived(readToday());

  useStatus(() => ({ text: describeMonth(today) }));
</script>

<div>
  <Month items={readItems(show)} day={today} {today} {long} />
</div>

<style>
  div {
    display: flex;
    min-height: 100%;
  }
</style>
