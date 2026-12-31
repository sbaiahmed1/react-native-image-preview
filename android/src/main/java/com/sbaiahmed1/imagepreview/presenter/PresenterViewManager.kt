package com.sbaiahmed1.imagepreview.presenter

import com.facebook.react.module.annotations.ReactModule
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.viewmanagers.ImagePreviewPresenterViewManagerDelegate
import com.facebook.react.viewmanagers.ImagePreviewPresenterViewManagerInterface
import com.sbaiahmed1.imagepreview.ImagePreviewViewManager

@ReactModule(name = PresenterViewManager.NAME)
internal class PresenterViewManager :
    ImagePreviewViewManager<PresenterView>(),
    ImagePreviewPresenterViewManagerInterface<PresenterView> {

  override val ownDelegate = ImagePreviewPresenterViewManagerDelegate(this)

  override fun getName(): String = NAME

  override fun createViewInstance(context: ThemedReactContext): PresenterView =
      PresenterView(context)

  override fun setVisible(view: PresenterView, value: Boolean) = Unit

  override fun setRequest(view: PresenterView, value: Int) = Unit

  companion object {
    const val NAME = "ImagePreviewPresenterView"
  }
}
