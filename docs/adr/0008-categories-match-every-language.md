# Shopping categories match every language at once

An item's category is found by checking its name against the grocery word lists of every supported language together, whatever language the person looking uses. One household can hold members who read different languages, and they share one supermarket order: if "melk" were only recognised for Dutch readers, the same list would sort differently on each phone. Quantity unit words ("stuks", "szt", "pacote") work the same way.

## Considered options

- **The viewer's language only:** smaller lists to match, but categories, and so the order of the list, would depend on who is looking.
- **The household members' languages:** stays consistent within the household, but sorting would change whenever someone joins or leaves.

## Consequences

A word that means different things in two languages has to go to the most likely category, or be left out. Adding a language means adding its word list before its category names show anything other than Other.
