module.exports = {
  dependency: {
    platforms: {
      android: {
        componentDescriptors: [
          'ImagePreviewPresenterViewComponentDescriptor',
          'ImagePreviewViewerViewComponentDescriptor',
          'ImagePreviewPageViewComponentDescriptor',
          'ImagePreviewChromeViewComponentDescriptor',
          'ImagePreviewTriggerViewComponentDescriptor',
        ],
        cmakeListsPath: 'src/main/jni/CMakeLists.txt',
      },
    },
  },
};
