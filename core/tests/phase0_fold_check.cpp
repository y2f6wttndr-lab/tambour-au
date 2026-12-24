#include "tambour/phase0_fold_drum.hpp"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <filesystem>
#include <fstream>
#include <stdexcept>
#include <vector>

namespace {
std::vector<float> readF32(const std::filesystem::path& p) {
  std::ifstream f(p, std::ios::binary | std::ios::ate);
  if (!f) throw std::runtime_error("Lecture impossible : " + p.string());
  const auto size = f.tellg();
  f.seekg(0);
  std::vector<float> v(static_cast<std::size_t>(size) / sizeof(float));
  f.read(reinterpret_cast<char*>(v.data()), static_cast<std::streamsize>(v.size() * sizeof(float)));
  return v;
}
} // namespace

int main(int argc, char** argv) {
  try {
    const std::filesystem::path golden = argc > 1 ? argv[1] : "golden";
    const std::vector<float> ref = readF32(golden / "fold-default-48k-seed1.f32");
    const std::size_t n = tambour::phase0::fold_default_frames(48000);
    std::printf("Batterie fold : frames attendus=%zu, reference=%zu\n", n, ref.size());
    std::vector<float> out(n), scratch(tambour::phase0::fold_default_scratch_frames(48000));
    const std::size_t gotN = tambour::phase0::render_fold_default(
        out.data(), out.size(), scratch.data(), scratch.size(), 48000, 1);
    if (gotN != n || out.size() != ref.size()) throw std::runtime_error("Nombre d'échantillons différent");
    double maxAbs = 0.0, sumSq = 0.0, sigSq = 0.0;
    std::int64_t first = -1, maxAt = -1;
    for (std::size_t i = 0; i < out.size(); ++i) {
      if (!std::isfinite(out[i])) throw std::runtime_error("Échantillon non fini");
      const double d = static_cast<double>(out[i]) - static_cast<double>(ref[i]);
      if (d != 0.0 && first < 0) first = static_cast<std::int64_t>(i);
      if (std::abs(d) > maxAbs) {
        maxAbs = std::abs(d);
        maxAt = static_cast<std::int64_t>(i);
      }
      sumSq += d * d;
      sigSq += static_cast<double>(ref[i]) * ref[i];
    }
    const double rms = std::sqrt(sumSq / static_cast<double>(out.size()));
    const double rmsDbfs = rms > 0.0 ? 20.0 * std::log10(rms) : -INFINITY;
    const double sigRms = std::sqrt(sigSq / static_cast<double>(ref.size()));
    std::printf("exact=%s premiere_diff=%lld max_abs=%.9g a=%lld\n",
                first < 0 ? "oui" : "non", static_cast<long long>(first), maxAbs, static_cast<long long>(maxAt));
    std::printf("erreur RMS=%.9g (%.3f dBFS), signal RMS=%.3f dBFS, erreur relative=%.2f dB\n",
                rms, rmsDbfs, 20.0 * std::log10(std::max(sigRms, 1e-300)),
                20.0 * std::log10(std::max(rms, 1e-300) / std::max(sigRms, 1e-300)));
    return rmsDbfs <= -80.0 ? 0 : 1;
  } catch (const std::exception& e) {
    std::fprintf(stderr, "ERREUR : %s\n", e.what());
    return 2;
  }
}
