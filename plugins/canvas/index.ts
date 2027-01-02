import { definePlugin } from '@cove/sdk/server';
import { account } from './account.ts';

export default definePlugin({
  label: 'Canvas',
  description: 'Courses, assignments, grades and modules from Canvas by Instructure',
  services: [account],
});
