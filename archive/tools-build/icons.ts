import { icons as lucide } from '@iconify-json/lucide';
import type { Plugin } from 'vite-plus';

// The search words come from another package than the icons, and it can be newer
export const iconTags: Plugin = {
  name: 'cove:icon-tags',
  enforce: 'pre',
  transform: {
    filter: { id: /\/lucide-static\/tags\.json$/ },
    handler(code) {
      const isKnown = ([name]: [string, unknown]) =>
        name in lucide.icons || name in (lucide.aliases ?? {});
      const tags = Object.entries(JSON.parse(code) as Record<string, string[]>);
      return JSON.stringify(Object.fromEntries(tags.filter(isKnown)));
    },
  },
};
