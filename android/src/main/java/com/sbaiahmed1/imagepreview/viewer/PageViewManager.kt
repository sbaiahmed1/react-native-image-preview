package com.sbaiahmed1.imagepreview.viewer

import com.facebook.react.module.annotations.ReactModule
import com.facebook.react.uimanager.ThemedReactContext
import com.facebook.react.uimanager.ViewManagerDelegate
import com.facebook.react.viewmanagers.ImagePreviewPageViewManagerDelegate
import com.facebook.react.viewmanagers.ImagePreviewPageViewManagerInterface
import com.sbaiahmed1.imagepreview.ImagePreviewViewManager

@ReactModule(name = PageViewManager.NAME)
internal class PageViewManager :
    ImagePreviewViewManager<PageView>(), ImagePreviewPageViewManagerInterface<PageView> {

  private val delegate = ImagePreviewPageViewManagerDelegate(this)

  override fun getDelegate(): ViewManagerDelegate<PageView> = delegate

  override fun getName(): String = NAME

  override fun createViewInstance(context: ThemedReactContext): PageView = PageView(context)

  override fun setPhoto(view: PageView, value: String?) = Unit

  override fun setIndex(view: PageView, value: Int) = Unit

  override fun setContentWidth(view: PageView, value: Double) = Unit

  override fun setContentHeight(view: PageView, value: Double) = Unit

  override fun setZoomable(view: PageView, value: Boolean) = Unit

  override fun setFillsPage(view: PageView, value: Boolean) = Unit

  override fun setContentReady(view: PageView, value: Boolean) = Unit

  override fun setAnnouncement(view: PageView, value: String?) = Unit

  companion object {
    const val NAME = "ImagePreviewPageView"
  }
}
