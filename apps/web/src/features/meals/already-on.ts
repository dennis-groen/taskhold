// What a lunch or a week needs, held against the lists: said on the week's row and the lunch's sheet

/** A list that has everything already, and what to say of amounts on it that fall short */
export type AlreadyOn = {
  list: { id: string; name: string };
  short: string[];
  /** How much of it is ticked off there */
  inCart: "none" | "some" | "all";
};

/** "Everything's on Groceries", or in the cart once it's ticked off there */
export function alreadyText({ list, inCart }: AlreadyOn): string {
  if (inCart === "all") return "Everything's in the cart";
  return `Everything's on ${list.name}${inCart === "some" ? " or in the cart" : ""}`;
}
