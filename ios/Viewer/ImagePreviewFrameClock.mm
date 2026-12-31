#import "ImagePreviewFrameClock.h"

#import <QuartzCore/QuartzCore.h>

@implementation ImagePreviewFrameClock {
  // Holds this clock for as long as it runs.
  CADisplayLink *_link;
}

- (BOOL)isRunning
{
  return _link != nil;
}

- (void)setRunning:(BOOL)running
{
  if (running == self.isRunning) {
    return;
  }
  if (!running) {
    [_link invalidate];
    _link = nil;
    return;
  }
  _link = [CADisplayLink displayLinkWithTarget:self selector:@selector(tick:)];
  _link.preferredFrameRateRange = CAFrameRateRangeMake(80, 120, 120);
  [_link addToRunLoop:NSRunLoop.mainRunLoop forMode:NSRunLoopCommonModes];
}

- (void)tick:(CADisplayLink *)link
{
  id<ImagePreviewFrameClockDelegate> delegate = self.delegate;
  if (delegate == nil) {
    self.running = NO;
    return;
  }
  [delegate frameClockDidTick:link.targetTimestamp];
}

@end
