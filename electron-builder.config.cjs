/** @type {import('electron-builder').Configuration} */
module.exports = {
  appId: 'com.leonxin0.paperreader',
  productName: 'PaperReader',
  directories: {
    output: 'dist',
  },
  win: {
    artifactName: '${productName}-${version}-Setup.${ext}',
    target: [
      {
        arch: ['x64'],
        target: 'nsis',
      },
    ],
  },
  nsis: {
    allowElevation: true,
    allowToChangeInstallationDirectory: true,
    createDesktopShortcut: 'always',
    createStartMenuShortcut: true,
    deleteAppDataOnUninstall: false,
    oneClick: false,
    perMachine: false,
    shortcutName: 'PaperReader',
    uninstallDisplayName: 'PaperReader',
  },
};
