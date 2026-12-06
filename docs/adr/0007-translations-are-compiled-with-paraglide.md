# Translations are compiled with Paraglide

The app's own words are messages compiled at build time with Paraglide JS: each one is a typed function per language, with Polish plural forms handled through `Intl.PluralRules`. British English is the source, and a message missing from any language fails `pnpm check`, so no screen ships half-translated. The app works offline under a strict Content Security Policy with React Compiler on. Compiled messages need no runtime library, nothing loaded over the network and no inline styles, and a renamed or deleted message is a type error rather than a blank in production.

## Considered options

- **i18next:** the most widely used, but it resolves keys from strings at runtime, types them loosely and is the heaviest bundle.
- **Lingui:** the standard ICU format and messages pulled out of components, but it needs a runtime and a catalog-compile step on top of the build.
- **A hand-written catalog:** nothing to install, but plurals, typing and the missing-message check would all be ours to build and maintain.
