import { definePlugin } from '@cove/sdk/server';
import { school } from './school.ts';

export default definePlugin({
  label: 'School',
  description: 'Your classes, with their assignments, modules and grades',
  services: [school],
});
