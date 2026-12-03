import { describe, expect, it } from "vitest";

import { ingredientLines, mealInputProblem } from "./meal-input.ts";

const meals = [
  { id: "lasagne", name: "Lasagne" },
  { id: "pasta", name: "Pasta" },
];
const ok = { name: "Pasta", ingredients: "Pasta\nPesto", note: "" };

describe("what's wrong with a meal's form", () => {
  it("is nothing for a fine meal, its own name in other case included", () => {
    expect(mealInputProblem(ok, { mealId: "pasta", meals })).toBeNull();
    expect(mealInputProblem({ ...ok, name: "PASTA" }, { mealId: "pasta", meals })).toBeNull();
  });

  it("asks for a name", () => {
    expect(mealInputProblem({ ...ok, name: "  " }, { mealId: "pasta", meals })).toEqual({
      field: "name",
      message: "Write what you're eating.",
    });
  });

  it("refuses another meal's name, case and accents aside", () => {
    expect(mealInputProblem({ ...ok, name: "lasagné" }, { mealId: "pasta", meals })).toEqual({
      field: "name",
      message: "There's already a meal called Lasagne.",
    });
  });

  it("keeps to the API's limits on ingredients and the note", () => {
    const many = Array.from({ length: 41 }, (_, i) => `Thing ${i}`).join("\n");
    expect(mealInputProblem({ ...ok, ingredients: many }, { mealId: "pasta", meals })?.field).toBe(
      "ingredients",
    );
    expect(
      mealInputProblem({ ...ok, ingredients: "x".repeat(101) }, { mealId: "pasta", meals })?.field,
    ).toBe("ingredients");
    expect(
      mealInputProblem({ ...ok, note: "x".repeat(501) }, { mealId: "pasta", meals })?.field,
    ).toBe("note");
  });
});

describe("ingredient lines", () => {
  it("are one per line, blank ones left out", () => {
    expect(ingredientLines(" 2 onions \n\nfeta\n")).toEqual(["2 onions", "feta"]);
  });
});
