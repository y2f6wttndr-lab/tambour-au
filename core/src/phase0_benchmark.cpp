#include "tambour/phase0_benchmark.hpp"
#include "tambour/phase0_fm.hpp"
#include "tambour/phase0_fold_drum.hpp"

#include <chrono>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

namespace tambour::phase0 {
namespace {

using Clock = std::chrono::steady_clock;

std::uint64_t fnv64(std::uint64_t h, const float* p, std::size_t n) {
  for (std::size_t i = 0; i < n; ++i) {
    std::uint32_t bits;
    std::memcpy(&bits, p + i, sizeof(bits));
    h ^= bits;
    h *= 1099511628211ULL;
  }
  return h;
}

} // namespace

BenchmarkResult run_phase0_benchmark(int sampleRate, int fmIterations, int drumIterations) {
  if (sampleRate <= 0 || fmIterations <= 0 || drumIterations <= 0)
    return BenchmarkResult{};

  BenchmarkResult r;
  r.sampleRate = sampleRate;
  r.fmIterations = fmIterations;
  r.drumIterations = drumIterations;

  const std::size_t fmFrames = static_cast<std::size_t>(sampleRate);
  std::vector<float> left(fmFrames), right(fmFrames);

  // Deux rendus de chauffe, hors mesure.
  for (int i = 0; i < 2; ++i) render_fm_default(left.data(), right.data(), fmFrames, sampleRate);

  const auto fmStart = Clock::now();
  for (int i = 0; i < fmIterations; ++i)
    render_fm_default(left.data(), right.data(), fmFrames, sampleRate);
  const auto fmEnd = Clock::now();
  const double fmMs =
      std::chrono::duration<double, std::milli>(fmEnd - fmStart).count();
  r.fmMsPerSecond = fmMs / static_cast<double>(fmIterations);
  r.fmCpuPercent1Track = r.fmMsPerSecond / 10.0; // ms de travail par 1000 ms d'audio
  r.fmCpuPercent8Tracks = r.fmCpuPercent1Track * 8.0;
  std::uint64_t h = 1469598103934665603ULL;
  h = fnv64(h, left.data(), fmFrames);
  h = fnv64(h, right.data(), fmFrames);
  r.fmChecksum = h;

  const std::size_t drumFrames = fold_default_frames(sampleRate);
  const std::size_t scratchFrames = fold_default_scratch_frames(sampleRate);
  std::vector<float> drumOut(drumFrames), scratch(scratchFrames);
  r.drumFrames = static_cast<int>(drumFrames);
  for (int i = 0; i < 2; ++i)
    render_fold_default(drumOut.data(), drumOut.size(), scratch.data(), scratch.size(), sampleRate);
  const auto dStart = Clock::now();
  for (int i = 0; i < drumIterations; ++i)
    render_fold_default(drumOut.data(), drumOut.size(), scratch.data(), scratch.size(), sampleRate);
  const auto dEnd = Clock::now();
  const double dMs = std::chrono::duration<double, std::milli>(dEnd - dStart).count();
  r.drumMsPerRender = dMs / static_cast<double>(drumIterations);
  const double drumAudioSeconds = static_cast<double>(drumFrames) / static_cast<double>(sampleRate);
  r.drumRealtimeMultiple =
      r.drumMsPerRender > 0.0 ? (drumAudioSeconds * 1000.0) / r.drumMsPerRender : 0.0;
  r.drumChecksum = fnv64(1469598103934665603ULL, drumOut.data(), drumFrames);
  return r;
}

std::string phase0_benchmark_json(const BenchmarkResult& r) {
  char buf[1024];
  std::snprintf(
      buf, sizeof(buf),
      "{\"benchmark\":\"tambour-phase0-v1\",\"sampleRate\":%d,"
      "\"fm\":{\"iterations\":%d,\"msPerOneSecondAudio\":%.4f,\"cpuPercent1Track\":%.3f,"
      "\"cpuPercent8TracksExtrapolated\":%.3f,\"checksum\":\"%016llx\"},"
      "\"foldDrum\":{\"iterations\":%d,\"frames\":%d,\"msPerRender\":%.4f,"
      "\"audioSecondsPerRender\":%.6f,\"realtimeMultiple\":%.2f,\"checksum\":\"%016llx\"}}",
      r.sampleRate, r.fmIterations, r.fmMsPerSecond, r.fmCpuPercent1Track,
      r.fmCpuPercent8Tracks, static_cast<unsigned long long>(r.fmChecksum),
      r.drumIterations, r.drumFrames, r.drumMsPerRender,
      r.sampleRate > 0 ? static_cast<double>(r.drumFrames) / static_cast<double>(r.sampleRate) : 0.0,
      r.drumRealtimeMultiple, static_cast<unsigned long long>(r.drumChecksum));
  return std::string(buf);
}

std::string run_phase0_benchmark_json(int sampleRate, int fmIterations, int drumIterations) {
  return phase0_benchmark_json(run_phase0_benchmark(sampleRate, fmIterations, drumIterations));
}

} // namespace tambour::phase0

extern "C" const char* tambour_phase0_benchmark_json(void) {
  static std::string result;
  result = tambour::phase0::run_phase0_benchmark_json(48000, 12, 5);
  return result.c_str();
}
