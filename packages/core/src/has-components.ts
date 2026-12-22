/** The shadow roots the scenes of the page have looked in (components.ts). */
export const shadowRoots = new Set<ShadowRoot>();

const OTHERS = "contains(local-name(), '-') and not(starts-with(local-name(), 'penumbra-'))";

/** Whether a node is, or has in it, a custom element that isn't the engine's own. */
export function hasComponents(node: Node): boolean {
  if (node.getRootNode() instanceof ShadowRoot) return true; // it is in one
  // (Asking for one node costs 9 µs, and most have nothing in them.)
  return (
    node instanceof Element &&
    (node.childElementCount > 0 || node.localName.includes("-")) &&
    document.evaluate(`boolean(descendant-or-self::*[${OTHERS}])`, node, null, 3).booleanValue
  );
}
