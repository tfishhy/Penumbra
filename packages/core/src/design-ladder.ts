/**
 * The depth ladder's facts the design tools share (packages/skill has them
 * in words): the range of heights, hover and press, and which elements are
 * text or form fields.
 */

/** The ladder's range, px: past ~40 an element looks like it is flying, past 64 it reads as lost. */
export const DEPTH_RANGE = { min: 0, max: 64 } as const;

/** The deepest an element is cut in (data-depth below 0): further down, a hole of a control's size is all shadow. */
export const DEEPEST = 24;

/** Hover and press heights for things you click (the skill's primary button: 4, hover 10, press 1). */
export const AUTO_INTERACTION = { hover: 10, press: 1 } as const;

/**
 * Elements that are text: given a data-depth they cast the shadow of their
 * box, a grey rectangle around letters that have no box of their own. The
 * skill gives them no depth; `data-depth-shape="text"` (large headings) or
 * a background of their own (a chip) are the ways out.
 */
export const TEXT_TAGS: ReadonlySet<string> = new Set([
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "p",
  "span",
  "label",
  "strong",
  "em",
  "b",
  "i",
  "small",
  "code",
  "blockquote",
]);

/** Form fields: they sit in the surface, so the skill leaves them flat. */
export const FIELD_TAGS: ReadonlySet<string> = new Set(["input", "select", "textarea"]);
