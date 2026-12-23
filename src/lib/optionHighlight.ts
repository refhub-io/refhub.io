// How autocomplete results highlight: refhub's purple, so a picked-to-be result reads as the brand,
// not the green accent (bibbi's @ list, the model picker, sharing a vault, a paper's relations).

/** The highlighted result (arrow keys, or under the pointer). */
export const OPTION_ACTIVE = 'bg-primary/15 text-primary';
/** A result under the pointer, in lists that highlight on hover only. */
export const OPTION_HOVER = 'hover:bg-primary/10 hover:text-primary';
/** A focused result, in lists of buttons. */
export const OPTION_FOCUS = 'focus:bg-primary/15 focus:text-primary';
/** A highlighted result's second line (year, venue, vault). */
export const OPTION_ACTIVE_META = 'text-primary/70';
