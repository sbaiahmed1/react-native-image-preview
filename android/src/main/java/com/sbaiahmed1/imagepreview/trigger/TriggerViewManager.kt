package com.sbaiahmed1.imagepreview.trigger

import com.facebook.react.module.annotations.ReactModule
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.ViewManagerDelegate
import com.facebook.react.viewmanagers.ImagePreviewTriggerViewManagerDelegate
import com.facebook.react.viewmanagers.ImagePreviewTriggerViewManagerInterface
import com.sbaiahmed1.imagepreview.ImagePreviewViewManager

@ReactModule(name = TriggerViewManager.NAME)
internal class TriggerViewManager :
    ImagePreviewViewManager<TriggerView>(), ImagePreviewTriggerViewManagerInterface<TriggerView> {

  private val delegate = ImagePreviewTriggerViewManagerDelegate(this)

  override fun getDelegate(): ViewManagerDelegate<TriggerView> = delegate

  override fun getName(): String = NAME

  override fun createViewInstance(context: ThemedReactContext): TriggerView = TriggerView(context)

  override fun setGroup(view: TriggerView, value: String?) = Unit

  override fun setPhoto(view: TriggerView, value: String?) = Unit

  companion object {
    const val NAME = "ImagePreviewTriggerView"
  }
}
