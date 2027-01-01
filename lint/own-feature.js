const APP_FEATURE = /(?:^|\/)apps\/(?:web|mobile)\/src\/features\/([^/]+)\//;
const SHARED_FEATURE = /^@taskhold\/core\/features\/([^/]+)\//;

export const ownFeature = {
  meta: { type: "problem", schema: [] },
  create(context) {
    const own = APP_FEATURE.exec(context.filename.replaceAll("\\", "/"))?.[1];
    if (!own) return {};

    const check = (source) => {
      if (typeof source?.value !== "string") return;
      const other = SHARED_FEATURE.exec(source.value)?.[1];
      if (!other || other === own) return;
      context.report({
        node: source,
        message: `Features don't import each other: ${own} can't use ${other}'s shared code. Compose features in a route instead.`,
      });
    };

    return {
      ImportDeclaration: (node) => check(node.source),
      ImportExpression: (node) => check(node.source),
      ExportNamedDeclaration: (node) => check(node.source),
      ExportAllDeclaration: (node) => check(node.source),
    };
  },
};
