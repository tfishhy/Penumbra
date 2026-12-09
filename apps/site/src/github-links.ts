import type { satteri } from "@astrojs/markdown-satteri";

/**
 * Markdown (Sätteri) plugin: relative links in docs/*.md, to ADRs and source
 * files, point into the repository on the site, so they open on GitHub.
 */
const REPO = "https://github.com/tfishhy/Penumbra/blob/main/docs/";

type HastPlugins = NonNullable<NonNullable<Parameters<typeof satteri>[0]>["hastPlugins"]>;

export const githubLinks: HastPlugins[number] = {
  name: "penumbra-github-links",
  element: {
    filter: ["a"],
    visit(node) {
      const href = node.properties?.href;
      if (typeof href !== "string" || /^([a-z]+:|#|\/)/i.test(href)) return;
      return { ...node, properties: { ...node.properties, href: new URL(href, REPO).href } };
    },
  },
};
