package com.sbaiahmed1.imagepreview.viewer

import com.facebook.react.module.annotations.ReactModule
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.ViewManagerDelegate
import com.facebook.react.viewmanagers.ImagePreviewChromeViewManagerDelegate
import com.facebook.react.viewmanagers.ImagePreviewChromeViewManagerInterface
import com.sbaiahmed1.imagepreview.ImagePreviewViewManager

@ReactModule(name = ChromeViewManager.NAME)
internal class ChromeViewManager :
    ImagePreviewViewManager<ChromeView>(), ImagePreviewChromeViewManagerInterface<ChromeView> {

  private val delegate = ImagePreviewChromeViewManagerDelegate(this)

  override fun getDelegate(): ViewManagerDelegate<ChromeView> = delegate

  override fun getName(): String = NAME

  override fun createViewInstance(context: ThemedReactContext): ChromeView = ChromeView(context)

  companion object {
    const val NAME = "ImagePreviewChromeView"
  }
}
