#pragma once

#include <cstdint>
#include <string>

namespace tambour::phase0 {

struct BenchmarkResult {
  int sampleRate = 48000;
  int fmIterations = 0;
  double fmMsPerSecond = 0.0;
  double fmCpuPercent1Track = 0.0;
  double fmCpuPercent8Tracks = 0.0;
  std::uint64_t fmChecksum = 0;
  int drumIterations = 0;
  int drumFrames = 0;
  double drumMsPerRender = 0.0;
  double drumRealtimeMultiple = 0.0;
  std::uint64_t drumChecksum = 0;
};

BenchmarkResult run_phase0_benchmark(int sampleRate = 48000,
                                     int fmIterations = 12,
                                     int drumIterations = 5);
std::string phase0_benchmark_json(const BenchmarkResult& result);
std::string run_phase0_benchmark_json(int sampleRate = 48000,
                                      int fmIterations = 12,
                                      int drumIterations = 5);

} // namespace tambour::phase0

extern "C" const char* tambour_phase0_benchmark_json(void);
