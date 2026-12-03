# A meal is kept once and planned by reference

A meal (its name, ingredients and note or link) is stored once per household, and a planned meal only points at it with a day and a cook. Editing Lasagne's ingredients on Thursday changes them for last month's Lasagne and next week's too. Cook again needs a meal to offer that outlives any one week, and a household that adds "parmesan" to Lasagne wants it there every time it's cooked, not only on the day they happened to edit.

## Considered options

- **A copy per day:** each planned meal carries its own ingredients, and Cook again copies the latest one. Past weeks would show exactly what was planned then, but a fix to the ingredients only lasts until someone plans an older copy, and Cook again would have to decide which of several same-named copies is "the" meal.
- **A copy per day with a link back to the meal:** both behaviours, and a question on every edit about which one you meant. Too much for a calm app.

## Consequences

Past weeks show a meal's current ingredients, not the ones it had then. Names have to be unique in a household (ignoring case and accents), so renaming onto a taken name is refused rather than merged. Forgetting a meal only hides it from Cook again, because past planned meals still point at it.
