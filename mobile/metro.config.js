// Metro bundler config. The app shares domain code with the website: types, Zod
// schemas and the status/severity rules are imported straight from ../web/lib
// (as `@/lib/...`, the same paths the website uses), so both clients stay in step.
const path = require('path');
const { getDefaultConfig } = require('expo/metro-config');

const projectRoot = __dirname;
const webLib = path.resolve(projectRoot, '../web/lib');
const src = path.resolve(projectRoot, 'src');

const config = getDefaultConfig(projectRoot);

config.watchFolders = [...(config.watchFolders ?? []), webLib];
config.resolver.nodeModulesPaths = [path.resolve(projectRoot, 'node_modules')];

const upstream = config.resolver.resolveRequest;
config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolve = upstream ?? context.resolveRequest;
  // Shared website modules
  if (moduleName.startsWith('@/lib/')) {
    return context.resolveRequest(context, path.join(webLib, moduleName.slice('@/lib/'.length)), platform);
  }
  // This app's own source
  if (moduleName.startsWith('~/')) {
    return context.resolveRequest(context, path.join(src, moduleName.slice(2)), platform);
  }
  // Packages imported by shared website code (zod) come from this app, so there is one copy
  if (context.originModulePath.startsWith(webLib) && !moduleName.startsWith('.') && !path.isAbsolute(moduleName)) {
    return context.resolveRequest({ ...context, originModulePath: path.join(projectRoot, 'package.json') }, moduleName, platform);
  }
  return resolve(context, moduleName, platform);
};

module.exports = config;
