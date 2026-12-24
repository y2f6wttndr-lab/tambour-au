#include "tambour/phase0_benchmark.hpp"

#include <cstdio>

int main() {
  const auto r = tambour::phase0::run_phase0_benchmark(48000, 12, 5);
  std::printf("%s\n", tambour::phase0::phase0_benchmark_json(r).c_str());
  std::printf("Lecture : %.3f %% d'un cœur pour 1 piste FM ; %.3f %% pour 8 pistes extrapolées (48 kHz).\n",
              r.fmCpuPercent1Track, r.fmCpuPercent8Tracks);
  std::printf("Batterie fold : %.3f ms par rendu de %.3f s ; %.1f x temps réel lors de la génération.\n",
              r.drumMsPerRender, static_cast<double>(r.drumFrames) / 48000.0,
              r.drumRealtimeMultiple);
  return (r.fmChecksum != 0 && r.drumChecksum != 0) ? 0 : 1;
}
