#include "tambour/phase0_fm.hpp"

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <string>
#include <vector>

namespace {

std::vector<float> readF32(const std::filesystem::path& p) {
  std::ifstream f(p, std::ios::binary | std::ios::ate);
  if (!f) throw std::runtime_error("Lecture impossible : " + p.string());
  const auto n = f.tellg();
  f.seekg(0);
  std::vector<float> v(static_cast<std::size_t>(n) / sizeof(float));
  f.read(reinterpret_cast<char*>(v.data()), static_cast<std::streamsize>(v.size() * sizeof(float)));
  return v;
}

struct Stat {
  double maxAbs = 0.0;
  double sumSq = 0.0;
  double signalSumSq = 0.0;
  std::int64_t firstNonZero = -1;
  std::int64_t maxAt = -1;
};

Stat compare(const std::vector<float>& a, const std::vector<float>& b) {
  if (a.size() != b.size()) throw std::runtime_error("Tailles différentes");
  Stat s;
  for (std::size_t i = 0; i < a.size(); ++i) {
    if (!std::isfinite(a[i]) || !std::isfinite(b[i])) throw std::runtime_error("Échantillon non fini");
    const double d = static_cast<double>(a[i]) - static_cast<double>(b[i]);
    if (d != 0.0 && s.firstNonZero < 0) s.firstNonZero = static_cast<std::int64_t>(i);
    const double ad = std::abs(d);
    if (ad > s.maxAbs) {
      s.maxAbs = ad;
      s.maxAt = static_cast<std::int64_t>(i);
    }
    s.sumSq += d * d;
    s.signalSumSq += static_cast<double>(b[i]) * b[i];
  }
  return s;
}

} // namespace

int main(int argc, char** argv) {
  try {
    const std::filesystem::path golden = argc > 1 ? argv[1] : "golden";
    constexpr std::size_t frames = 48000;
    constexpr int sr = 48000;
    std::vector<float> L(frames), R(frames);
    tambour::phase0::render_fm_default(L.data(), R.data(), frames, sr);

    std::vector<float> got(frames * 2), ref = readF32(golden / "fm-default-48k-seed1.f32");
    for (std::size_t i = 0; i < frames; ++i) {
      got[2 * i] = L[i];
      got[2 * i + 1] = R[i];
    }
    const Stat s = compare(got, ref);
    const double rms = std::sqrt(s.sumSq / static_cast<double>(ref.size()));
    const double signalRms = std::sqrt(s.signalSumSq / static_cast<double>(ref.size()));
    const double rmsDbfs = rms > 0.0 ? 20.0 * std::log10(rms) : -INFINITY;
    std::printf("FM phase 0 : frames=%zu exact=%s premiere_diff=%lld max_abs=%.9g a=%lld\n",
                frames, s.firstNonZero < 0 ? "oui" : "non",
                static_cast<long long>(s.firstNonZero), s.maxAbs, static_cast<long long>(s.maxAt));
    std::printf("erreur RMS=%.9g (%.3f dBFS), signal RMS=%.3f dBFS, erreur relative=%.2f dB\n",
                rms, rmsDbfs, 20.0 * std::log10(std::max(signalRms, 1e-300)),
                20.0 * std::log10(std::max(rms, 1e-300) / std::max(signalRms, 1e-300)));
    return rmsDbfs <= -80.0 ? 0 : 1;
  } catch (const std::exception& e) {
    std::fprintf(stderr, "ERREUR : %s\n", e.what());
    return 2;
  }
}
