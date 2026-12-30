package com.sbaiahmed1.imagepreview.presenter

import com.facebook.react.module.annotations.ReactModule
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.ViewManagerDelegate
import com.facebook.react.viewmanagers.ImagePreviewPresenterViewManagerDelegate
import com.facebook.react.viewmanagers.ImagePreviewPresenterViewManagerInterface
import com.sbaiahmed1.imagepreview.ImagePreviewViewManager

@ReactModule(name = PresenterViewManager.NAME)
internal class PresenterViewManager :
    ImagePreviewViewManager<PresenterView>(),
    ImagePreviewPresenterViewManagerInterface<PresenterView> {

  private val delegate = ImagePreviewPresenterViewManagerDelegate(this)

  override fun getDelegate(): ViewManagerDelegate<PresenterView> = delegate

  override fun getName(): String = NAME

  override fun createViewInstance(context: ThemedReactContext): PresenterView =
      PresenterView(context)

  override fun setVisible(view: PresenterView, value: Boolean) = Unit

  companion object {
    const val NAME = "ImagePreviewPresenterView"
  }
}
