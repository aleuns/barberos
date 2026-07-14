const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const nativeBuildArtifacts = [
  /.*\/node_modules\/.*\/android\/build\/.*/,
  /.*\/node_modules\/.*\/ios\/build\/.*/,
];

config.resolver.blockList = [
  ...(Array.isArray(config.resolver.blockList)
    ? config.resolver.blockList
    : config.resolver.blockList
      ? [config.resolver.blockList]
      : []),
  ...nativeBuildArtifacts,
];

module.exports = config;