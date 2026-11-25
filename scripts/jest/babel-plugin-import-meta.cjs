// Jest runs the Node 24 tooling scripts as CommonJS, where `import.meta` does not exist.
// This plugin rewrites the two forms the scripts use:
//   import.meta.main     -> false (a module imported by a test is never the entry point)
//   import.meta.url      -> the file URL of the module
//   import.meta.dirname  -> __dirname
//   import.meta.filename -> __filename
module.exports = function importMetaPlugin({ types: t }) {
  return {
    name: 'facebreak-import-meta',
    visitor: {
      MemberExpression(path) {
        const { node } = path;
        if (!t.isMetaProperty(node.object)) return;
        if (node.object.meta.name !== 'import' || node.object.property.name !== 'meta') return;
        if (!t.isIdentifier(node.property)) return;
        switch (node.property.name) {
          case 'main':
            path.replaceWith(t.booleanLiteral(false));
            break;
          case 'url':
            path.replaceWith(
              t.memberExpression(
                t.callExpression(
                  t.memberExpression(t.callExpression(t.identifier('require'), [t.stringLiteral('node:url')]), t.identifier('pathToFileURL')),
                  [t.identifier('__filename')],
                ),
                t.identifier('href'),
              ),
            );
            break;
          case 'dirname':
            path.replaceWith(t.identifier('__dirname'));
            break;
          case 'filename':
            path.replaceWith(t.identifier('__filename'));
            break;
          default:
            break;
        }
      },
    },
  };
};
