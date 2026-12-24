#import <AVFoundation/AVFoundation.h>
#import <AudioToolbox/AudioToolbox.h>
#import <Foundation/Foundation.h>

#include <algorithm>
#include <cmath>
#include <cstdio>

#import "SineAudioUnit.h"

namespace {

struct TwoNonInterleavedBuffers {
  AudioBufferList list;
  AudioBuffer second;
};

} // namespace

// Test fumée macOS : instancie la classe AUv3 sans hôte, alloue les ressources
// de rendu, rend deux blocs de 128 échantillons et vérifie le sinus exact.
// Il ne remplace pas AUM ni la validation d'enregistrement de l'extension.
int main() {
  @autoreleasepool {
    AudioComponentDescription desc{};
    desc.componentType = kAudioUnitType_MusicDevice;
    desc.componentSubType = 0x7473696E;       // 'tsin'
    desc.componentManufacturer = 0x544D4252; // 'TMBR'

    NSError *error = nil;
    TambourSineAudioUnit *unit =
        [[TambourSineAudioUnit alloc] initWithComponentDescription:desc options:0 error:&error];
    if (unit == nil) {
      std::fprintf(stderr, "SINE_SMOKE_FAIL init: %s\n",
                   error.localizedDescription.UTF8String);
      return 1;
    }
    if (unit.inputBusses.count != 0 || unit.outputBusses.count != 1) {
      std::fprintf(stderr, "SINE_SMOKE_FAIL busses in=%lu out=%lu\n",
                   static_cast<unsigned long>(unit.inputBusses.count),
                   static_cast<unsigned long>(unit.outputBusses.count));
      return 2;
    }
    AUAudioUnitBus *bus = [unit.outputBusses objectAtIndexedSubscript:0];
    if (bus.format.channelCount != 2 || bus.format.sampleRate != 48000.0) {
      std::fprintf(stderr, "SINE_SMOKE_FAIL format\n");
      return 3;
    }
    if (![unit allocateRenderResourcesAndReturnError:&error]) {
      std::fprintf(stderr, "SINE_SMOKE_FAIL allocate: %s\n",
                   error.localizedDescription.UTF8String);
      return 4;
    }

    constexpr AUAudioFrameCount frames = 128;
    constexpr double twoPi = 6.283185307179586476925286766559;
    float left[frames] = {};
    float right[frames] = {};
    AUInternalRenderBlock block = unit.internalRenderBlock;
    double maxError = 0.0;
    float firstLeft[8] = {};
    float firstRight[8] = {};

    for (int blockIndex = 0; blockIndex < 2; ++blockIndex) {
      for (AUAudioFrameCount i = 0; i < frames; ++i) {
        left[i] = 0.0f;
        right[i] = 0.0f;
      }
      TwoNonInterleavedBuffers buffers{};
      buffers.list.mNumberBuffers = 2;
      AudioBuffer a{};
      a.mNumberChannels = 1;
      a.mDataByteSize = frames * sizeof(float);
      a.mData = left;
      buffers.list.mBuffers[0] = a;
      AudioBuffer b = a;
      b.mData = right;
      buffers.list.mBuffers[1] = b;

      AudioUnitRenderActionFlags flags = 0;
      AudioTimeStamp timestamp{};
      timestamp.mSampleTime = blockIndex * frames;
      timestamp.mFlags = kAudioTimeStampSampleTimeValid;
      const AUAudioUnitStatus status =
          block(&flags, &timestamp, frames, 0, &buffers.list, nullptr, nullptr);
      if (status != noErr) {
        std::fprintf(stderr, "SINE_SMOKE_FAIL render status=%d\n", static_cast<int>(status));
        [unit deallocateRenderResources];
        return 5;
      }
      if (blockIndex == 0) {
        for (int i = 0; i < 8; ++i) {
          firstLeft[i] = left[i];
          firstRight[i] = right[i];
        }
      }

      for (AUAudioFrameCount i = 0; i < frames; ++i) {
        const double n = static_cast<double>(blockIndex * frames + i);
        const double expected = 0.1 * std::sin(twoPi * 440.0 * n / 48000.0);
        const double eL = std::abs(static_cast<double>(left[i]) - expected);
        const double eR = std::abs(static_cast<double>(right[i]) - expected);
        if (!std::isfinite(left[i]) || !std::isfinite(right[i])) {
          std::fprintf(stderr, "SINE_SMOKE_FAIL non-finite\n");
          [unit deallocateRenderResources];
          return 6;
        }
        maxError = std::max(maxError, std::max(eL, eR));
      }
    }
    [unit deallocateRenderResources];

    if (maxError > 1e-5) {
      std::fprintf(stderr, "SINE_SMOKE_FAIL maxError=%.9g\nfirstLeft:", maxError);
      for (int i = 0; i < 8; ++i) std::fprintf(stderr, " %.8g", firstLeft[i]);
      std::fprintf(stderr, "\nfirstRight:");
      for (int i = 0; i < 8; ++i) std::fprintf(stderr, " %.8g", firstRight[i]);
      std::fprintf(stderr, "\nexpected:");
      for (int i = 0; i < 8; ++i) {
        std::fprintf(stderr, " %.8g", 0.1 * std::sin(twoPi * 440.0 * i / 48000.0));
      }
      std::fprintf(stderr, "\n");
      return 7;
    }
    std::printf("SINE_SMOKE_OK sampleRate=48000 channels=2 frames=256 frequencyHz=440 amplitude=0.1 maxError=%.9g\n",
                maxError);
    return 0;
  }
}
