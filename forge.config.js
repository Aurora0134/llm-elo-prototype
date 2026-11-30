'use strict';

// Electron Forge 打包配置：Windows 下产出 squirrel 安装包与 zip 便携包。
// 应用名与应用一致（llm-elo），产物目录 out/（已被 .gitignore 覆盖）。

// 应用当前无运行时依赖（仅 Electron 运行时与 Node 内置模块），node_modules
// 全部为构建工具链，整体排除在 asar 之外；若日后引入运行时依赖，需移除
// 对应 ignore 规则。其余排除项为开发与验证用的本地文件。
const IGNORE_RULES = [
  /^\/node_modules\//,
  /^\/tmp-user-data\//,
  /^\/cdp-/,
  /^\/\.gitignore$/,
  /^\/\.npmrc$/,
  /^\/pnpm-workspace\.yaml$/,
  /^\/forge\.config\.js$/,
];

module.exports = {
  packagerConfig: {
    name: 'llm-elo',
    executableName: 'llm-elo',
    asar: true,
    ignore: IGNORE_RULES,
    download: {
      // 显式提供官方发布校验和，@electron/get 将本地生成校验文件，
      // 避免每次打包都联网拉取 GitHub 上的 SHASUMS256.txt（该请求在
      // 本机网络下不稳定，且二进制 zip 已在 @electron/get 缓存中）。
      // 注意：升级 electron 版本时需同步更新此哈希（可对
      // node_modules/electron 安装时下载的 zip 计算 SHA256，或取自
      // 官方 release 的 SHASUMS256.txt）。
      checksums: {
        'electron-v45.5.0-win32-x64.zip':
          '20155c8b8aa5b1f575f3757bdf21490e0bac2f19a65a26ce9ba99bcf9f2c69bd',
      },
    },
  },
  rebuildConfig: {},
  makers: [
    {
      name: '@electron-forge/maker-squirrel',
      config: {
        name: 'llm-elo',
        // NuGet 打包必填元数据，取产品名，不含个人信息。
        authors: 'llm-elo',
      },
    },
    {
      name: '@electron-forge/maker-zip',
      platforms: ['win32'],
    },
  ],
};
