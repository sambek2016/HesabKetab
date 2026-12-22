/**
 * The app uses expo-file-system for model downloads and does not call
 * Sherpa's optional filesystem or background-download manager APIs.
 * Keep those peer packages installed for package compatibility, but do not
 * autolink their native modules into Android (RN 0.81 Codegen rejects the
 * ArrayBuffer spec in @dr.pogodin/react-native-fs).
 */
module.exports = {
  dependencies: {
    '@dr.pogodin/react-native-fs': {
      platforms: { android: null },
    },
    '@kesha-antonov/react-native-background-downloader': {
      platforms: { android: null },
    },
  },
};
