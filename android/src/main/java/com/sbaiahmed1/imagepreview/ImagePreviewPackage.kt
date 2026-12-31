package com.sbaiahmed1.imagepreview

import com.facebook.react.BaseReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.module.model.ReactModuleInfoProvider
import com.facebook.react.uimanager.ViewManager
import com.sbaiahmed1.imagepreview.presenter.PresenterViewManager
import com.sbaiahmed1.imagepreview.trigger.TriggerViewManager
import com.sbaiahmed1.imagepreview.viewer.ChromeViewManager
import com.sbaiahmed1.imagepreview.viewer.PageViewManager
import com.sbaiahmed1.imagepreview.viewer.StripViewManager
import com.sbaiahmed1.imagepreview.viewer.ViewerViewManager

class ImagePreviewPackage : BaseReactPackage() {
  override fun createViewManagers(
      reactContext: ReactApplicationContext
  ): List<ViewManager<*, *>> =
      listOf(
          PresenterViewManager(),
          ViewerViewManager(),
          StripViewManager(),
          PageViewManager(),
          ChromeViewManager(),
          TriggerViewManager(),
      )

  override fun getModule(name: String, reactContext: ReactApplicationContext): NativeModule? = null

  override fun getReactModuleInfoProvider() = ReactModuleInfoProvider { emptyMap() }
}
