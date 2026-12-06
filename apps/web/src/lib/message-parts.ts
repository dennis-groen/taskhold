import { Fragment, createElement, type ReactNode } from "react";

// Marks where each part goes in the message's text. Private-use characters, so no translation or
// typed name can contain them.
const OPEN = "";
const CLOSE = "";

/**
 * A whole sentence from a message with styled parts in it, so a translation can move them:
 * `messageParts(m.shopping_adds_to, { list: <b>{name}</b> })` for "Adds to {list}". Each language
 * keeps the sentence in one piece and puts `{list}` where its word order wants it. `values` are
 * the message's plain inputs, such as the `count` a plural is chosen by.
 */
export function messageParts<Key extends string, Values extends object = object>(
  message: (inputs: Record<Key, string> & Values) => string,
  parts: Record<Key, ReactNode>,
  values?: Values,
): ReactNode {
  const byKey = new Map<string, ReactNode>(Object.entries(parts));
  const marks: Record<string, string> = {};
  for (const key of byKey.keys()) marks[key] = `${OPEN}${key}${CLOSE}`;
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- has a mark for every key of parts, and values
  const text = message({ ...values, ...marks } as Record<Key, string> & Values);
  // split() with a capture group alternates text, key, text, key, … text
  return text
    .split(new RegExp(`${OPEN}(.*?)${CLOSE}`, "u"))
    .map((piece, index) =>
      index % 2 === 0
        ? piece
        : createElement(Fragment, { key: `${piece}-${index}` }, byKey.get(piece)),
    );
}
