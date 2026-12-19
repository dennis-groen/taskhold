# Plain lists are guessed on the phone

Whether a shopping list sorts into aisles or shows as a plain list ([proposal](../proposals/plain-lists.md)) is worked out by the app from the list's items, each time it draws the list (`features/shopping/plain-lists.ts`). The API stores only the household's choice when someone overrides the guess (`shopping_list.sort_by_aisle`, null meaning "decide by the items"), never the guess itself.

The guess needs the word list (`grocery-words.ts`) and the household's moved items, both already on the phone, and it has to follow every add, rename and delete straight away, offline too. Storing it would mean a write every time someone adds an item, and an answer that's stale as soon as an item changes offline.

While a trip is running on a list, each phone holds the guess it first made during that trip (`holdForTrip`, in memory, by trip id), so a housemate adding from home can't regroup the rows under the shopper's thumb. The hold is per device on purpose: it costs no writes and no state across devices. Because two phones can hold different shapes, a choice made in the ⋯ menu during a trip is always stored as the choice, never as null, so it shows the same everywhere.

## Considered options

- **The API computes and sends the shape:** one answer for every phone, but it would need the word list on the server, a change to it with every word added, and a round trip before an item added offline could reshape its list.
- **Storing the shape when it changes:** every add could write to the list, and two phones adding at once would race.
- **Hysteresis (sort above one threshold, stop below a lower one):** needs to remember what the list showed, which brings back one of the two options above.
- **A list type chosen when making a list:** one more choice at the moment people least want one.

## Consequences

- Two phones on different app versions, or with different moved items loaded, can draw the same list differently for a while. Older apps ignore the choice and sort every list by name.
- Changing the rule (the threshold, which aisles count as food) is a web change only, and takes effect for every list as phones switch to the new version.
- A trip's hold lives as long as the page; reloading during a trip holds whatever the list looks like then.
