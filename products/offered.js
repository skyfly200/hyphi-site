// Which choices go together. A choice in products/catalog.json can have "only": { "topper": ["lily"] }: it is offered only while the option "topper" is one of these.
// The customizers, the price and order check and the saved designs all ask here, so they can't disagree.

/** picked: the choice of each option, by id. An option that is not picked yet does not rule anything out. */
export const isOffered = (choice, picked) => Object.entries(choice?.only ?? {}).every(([id, may]) => picked?.[id] == null || may.includes(picked[id]));
