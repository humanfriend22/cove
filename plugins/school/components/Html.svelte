<!-- Text from a source, and the only place that shows HTML Cove did not make -->
<script lang="ts">
  import DOMPurify from 'dompurify';
  import { hostOf, webAddress } from '../place.ts';

  const { text }: { text: string } = $props();

  // A copy of its own, so that the hook is not added to one that is shared
  const purifier = DOMPurify(window);
  purifier.addHook('afterSanitizeAttributes', node => {
    if (!('target' in node)) return;
    node.setAttribute('target', '_blank');
    node.setAttribute('rel', 'noopener noreferrer');
  });

  // A frame, such as a Google Doc, becomes a link, or it would be gone unnoticed
  function linkFrames(html: string) {
    const { body } = new DOMParser().parseFromString(html, 'text/html');
    for (const frame of body.querySelectorAll('iframe')) {
      const url = webAddress(frame.getAttribute('src'));
      if (!url) continue;
      const link = document.createElement('a');
      link.href = url;
      link.textContent = `Open ${hostOf(url)}`;
      frame.replaceWith(link);
    }
    return body.innerHTML;
  }

  const clean = $derived(
    purifier.sanitize(linkFrames(text), {
      USE_PROFILES: { html: true, mathMl: true },
      FORBID_TAGS: ['style', 'form', 'input', 'button', 'select', 'textarea'],
      // Cove's own CSS uses classes and data attributes, so these could restyle the text too
      FORBID_ATTR: ['style', 'class', 'id'],
      ALLOW_DATA_ATTR: false,
    }),
  );
</script>

<div>
  {@html clean}
</div>

<style>
  div {
    overflow-wrap: anywhere;
    font-size: 1rem;
    line-height: 1.625rem;
  }

  div :global(:is(p, ul, ol, table, blockquote, pre)) {
    margin: 0 0 1rem;
  }

  div :global(:is(h1, h2, h3, h4)) {
    margin: 1.75rem 0 1rem;
    font-size: 1.125rem;
  }

  div > :global(:first-child) {
    margin-top: 0;
  }

  div :global(:is(ul, ol)) {
    padding-left: 1.5rem;
  }

  div :global(li) {
    margin-bottom: 0.375rem;
  }

  div :global(img) {
    max-width: 100%;
    height: auto;
  }

  div :global(table) {
    display: block;
    overflow-x: auto;
    border-collapse: collapse;
  }

  div :global(:is(td, th)) {
    padding: 0.5rem 0.875rem;
    border: 1px solid var(--border);
    text-align: left;
  }

  div :global(blockquote) {
    padding-left: 1rem;
    border-left: 2px solid var(--input);
    color: var(--heading);
  }

  div :global(pre) {
    overflow-x: auto;
  }
</style>
