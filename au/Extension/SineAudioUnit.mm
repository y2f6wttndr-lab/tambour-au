#import "SineAudioUnit.h"

#include <cmath>

namespace {
struct SineKernel {
  double sampleRate = 48000.0;
  double phase = 0.0;
  double phaseIncrement = 2.0 * 3.14159265358979323846 * 440.0 / 48000.0;
};
} // namespace

@implementation TambourSineAudioUnit {
  AUAudioUnitBusArray *_inputBuses;
  AUAudioUnitBusArray *_outputBuses;
  AUAudioUnitBus *_outputBus;
  SineKernel _kernel;
}

- (instancetype)initWithComponentDescription:(AudioComponentDescription)componentDescription
                                     options:(AudioComponentInstantiationOptions)options
                                       error:(NSError **)outError {
  self = [super initWithComponentDescription:componentDescription options:options error:outError];
  if (self == nil) return nil;

  AVAudioFormat *format = [[AVAudioFormat alloc] initStandardFormatWithSampleRate:48000.0 channels:2];
  _outputBus = [[AUAudioUnitBus alloc] initWithFormat:format error:outError];
  if (_outputBus == nil) return nil;
  _outputBus.maximumChannelCount = 2;
  _outputBuses = [[AUAudioUnitBusArray alloc] initWithAudioUnit:self
                                                         busType:AUAudioUnitBusTypeOutput
                                                          busses:@[_outputBus]];
  _inputBuses = [[AUAudioUnitBusArray alloc] initWithAudioUnit:self
                                                       busType:AUAudioUnitBusTypeInput
                                                        busses:@[]];
  self.maximumFramesToRender = 4096;
  return self;
}

- (AUAudioUnitBusArray *)inputBusses {
  return _inputBuses;
}

- (AUAudioUnitBusArray *)outputBusses {
  return _outputBuses;
}

- (NSArray<NSNumber *> *)channelCapabilities {
  // Paires (entrées, sorties) : instrument sans entrée, deux sorties.
  return @[@0, @2];
}

- (BOOL)allocateRenderResourcesAndReturnError:(NSError **)outError {
  if (![super allocateRenderResourcesAndReturnError:outError]) return NO;
  const double sr = _outputBus.format.sampleRate;
  if (!(sr > 0.0)) return NO;
  _kernel.sampleRate = sr;
  _kernel.phase = 0.0;
  _kernel.phaseIncrement = 2.0 * 3.14159265358979323846 * 440.0 / sr;
  return YES;
}

- (AUInternalRenderBlock)internalRenderBlock {
  // Pointeur simple vers un état déjà alloué : le bloc ne fait aucun appel
  // Objective-C, aucune allocation et aucun verrou.
  SineKernel *kernel = &_kernel;
  return ^AUAudioUnitStatus(AudioUnitRenderActionFlags *actionFlags,
                            const AudioTimeStamp *timestamp,
                            AUAudioFrameCount frameCount,
                            NSInteger outputBusNumber,
                            AudioBufferList *outputData,
                            const AURenderEvent *__nullable realtimeEventListHead,
                            AURenderPullInputBlock __nullable pullInputBlock) {
    if (outputBusNumber != 0 || outputData == nullptr) return kAudioUnitErr_InvalidParameter;

    const double inc = kernel->phaseIncrement;
    double phase = kernel->phase;
    const double twoPi = 2.0 * 3.14159265358979323846;
    // Une même phase pour tous les canaux du bloc. Le format standard d'AUv3
    // est non entrelacé (un AudioBuffer par canal) : la phase doit avancer une
    // fois par trame, pas une fois par tampon.
    for (AUAudioFrameCount i = 0; i < frameCount; ++i) {
      const float sample = static_cast<float>(std::sin(phase) * 0.1);
      for (UInt32 b = 0; b < outputData->mNumberBuffers; ++b) {
        AudioBuffer *buffer = &outputData->mBuffers[b];
        if (buffer->mData == nullptr || buffer->mNumberChannels == 0) continue;
        float *dst = static_cast<float *>(buffer->mData);
        for (UInt32 c = 0; c < buffer->mNumberChannels; ++c)
          dst[i * buffer->mNumberChannels + c] = sample;
      }
      phase += inc;
      if (phase > twoPi) phase -= twoPi;
    }
    kernel->phase = phase;
    return noErr;
  };
}

@end
