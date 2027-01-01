Reflect.deleteProperty(Array.prototype, "toSorted");
Reflect.deleteProperty(globalThis, "structuredClone");
for (const name of ["ListFormat", "PluralRules", "RelativeTimeFormat", "Segmenter"]) {
  Reflect.deleteProperty(Intl, name);
}
