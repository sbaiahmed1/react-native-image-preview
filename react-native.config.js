module.exports = {
  dependency: {
    platforms: {
      android: {
        componentDescriptors: [
          'ImagePreviewPresenterViewComponentDescriptor',
          'ImagePreviewViewerViewComponentDescriptor',
          'ImagePreviewStripViewComponentDescriptor',
          'ImagePreviewPageViewComponentDescriptor',
          'ImagePreviewChromeViewComponentDescriptor',
          'ImagePreviewTriggerViewComponentDescriptor',
        ],
        cmakeListsPath: 'src/main/jni/CMakeLists.txt',
      },
    },
  },
};
