package com.sbaiahmed1.imagepreview.viewer

import com.facebook.react.module.annotations.ReactModule
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.viewmanagers.ImagePreviewStripViewManagerDelegate
import com.facebook.react.viewmanagers.ImagePreviewStripViewManagerInterface
import com.sbaiahmed1.imagepreview.ImagePreviewViewManager

@ReactModule(name = StripViewManager.NAME)
internal class StripViewManager :
    ImagePreviewViewManager<StripView>(), ImagePreviewStripViewManagerInterface<StripView> {

  override val ownDelegate = ImagePreviewStripViewManagerDelegate(this)

  override fun getName(): String = NAME

  override fun createViewInstance(context: ThemedReactContext): StripView = StripView(context)

  companion object {
    const val NAME = "ImagePreviewStripView"
  }
}
