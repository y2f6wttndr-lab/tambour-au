#include "tambour/phase0_fold_drum.hpp"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstddef>
#include <cstdint>

namespace tambour::phase0 {
namespace {

constexpr double kPi = 3.141592653589793238462643383279502884;
constexpr double kTwoPi = 2.0 * kPi;

struct Mulberry32 {
  std::uint32_t state;
  explicit Mulberry32(std::uint32_t seed) : state(seed) {}
  double random() {
    state += 0x6D2B79F5u;
    std::uint32_t t = state;
    t = (t ^ (t >> 15)) * (t | 1u);
    t ^= t + ((t ^ (t >> 7)) * (t | 61u));
    return static_cast<double>(t ^ (t >> 14)) / 4294967296.0;
  }
  double rnd() { return random() * 2.0 - 1.0; }
};

struct Biquad {
  double b0 = 1.0, b1 = 0.0, b2 = 0.0, a1 = 0.0, a2 = 0.0;
  double x1 = 0.0, x2 = 0.0, y1 = 0.0, y2 = 0.0;

  enum class Type { Lp, Hp, Bp };
  Biquad(Type type, double f, double q, double sr) {
    f = std::min(std::max(f, 10.0), sr * 0.45);
    const double w = kTwoPi * f / sr;
    const double c = std::cos(w);
    const double s = std::sin(w);
    const double al = s / (2.0 * q);
    if (type == Type::Lp) {
      b0 = (1.0 - c) * 0.5;
      b1 = 1.0 - c;
      b2 = b0;
    } else if (type == Type::Hp) {
      b0 = (1.0 + c) * 0.5;
      b1 = -(1.0 + c);
      b2 = b0;
    } else {
      b0 = al;
      b1 = 0.0;
      b2 = -al;
    }
    const double a0 = 1.0 + al;
    b0 /= a0;
    b1 /= a0;
    b2 /= a0;
    a1 = -2.0 * c / a0;
    a2 = (1.0 - al) / a0;
  }
  double run(double x) {
    const double y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    return y;
  }
};

constexpr double kTauOfCoef = 8.2;
constexpr double kTauOfBase = 0.012;
constexpr double kDecay = 0.4;
constexpr double kP1 = 0.25;
constexpr double kP2 = 0.55;
constexpr double kPclick = 0.25;
constexpr double kPpunch = 0.55;
constexpr double kPcurve = 0.35;
constexpr double kPsat = 0.25;

double tau_of(double decay) {
  return decay > 0.97 ? 60.0 : kTauOfBase * std::pow(2.0, decay * kTauOfCoef);
}

double js_round(double x) { return std::floor(x + 0.5); }

double tri(double x) {
  const double t = (x - 1.0) / 4.0;
  return 1.0 - 4.0 * std::abs(t - js_round(t));
}

double length_for_default(double tau) {
  const double base = tau * 7.0 + 0.03;
  return std::min(4.0, std::max(0.03, base));
}

double base_frequency() {
  // hzA(0, tune=.2, q=false), famille kick : [28, 700]
  return 28.0 * std::pow(700.0 / 28.0, 0.2);
}

double pitch_envelope_seconds() {
  const double f = base_frequency();
  const double pk = std::pow(2.0, (0.5 - kPcurve) * 3.0);
  return (f < 90.0 ? 0.045 : (f < 200.0 ? 0.03 : 0.022)) * pk;
}

void build_halfband(std::array<float, 47>& h) {
  constexpr int N = 47;
  const double c = (N - 1) / 2.0;
  double sum = 0.0;
  for (int i = 0; i < N; ++i) {
    const double k = i - c;
    const double x = k / 2.0;
    const double sinc = (k == 0.0) ? 1.0 : std::sin(kPi * x) / (kPi * x);
    const double w = 0.42 - 0.5 * std::cos(kTwoPi * i / (N - 1)) +
                     0.08 * std::cos(4.0 * kPi * i / (N - 1));
    const float hv = static_cast<float>(sinc * w);
    h[static_cast<std::size_t>(i)] = hv;
    sum += static_cast<double>(hv);
  }
  for (auto& x : h) x = static_cast<float>(static_cast<double>(x) / sum);
}

} // namespace

std::size_t fold_default_frames(int sample_rate) {
  const double sr = static_cast<double>(sample_rate);
  const double tau = tau_of(kDecay);
  return static_cast<std::size_t>(std::ceil(length_for_default(tau) * sr));
}

std::size_t fold_default_scratch_frames(int sample_rate) {
  return fold_default_frames(sample_rate) * 2;
}

std::size_t render_fold_default(float* out,
                                std::size_t out_capacity,
                                float* scratch,
                                std::size_t scratch_capacity,
                                int sample_rate,
                                std::uint32_t seed) {
  const double sr0 = static_cast<double>(sample_rate);
  const double tau = tau_of(kDecay);
  const std::size_t n = fold_default_frames(sample_rate);
  const std::size_t n2 = n * 2;
  if (n == 0 || n > out_capacity || n2 > scratch_capacity) return 0;

  // --- Synthèse « fold » suréchantillonnée x2 (SR=2*sr0), écrite en float à
  // chaque échantillon comme dans le Float32Array JavaScript.
  const double sr_os = sr0 * 2.0;
  const double f0 = base_frequency();
  const double g = 1.0 + kP1 * 7.0;
  const double pe = kP2 * 8.0;
  const double pe_t = pitch_envelope_seconds();
  double ph = 0.0;
  for (std::size_t i = 0; i < n2; ++i) {
    const double t = static_cast<double>(i) / sr_os;
    ph += f0 * (1.0 + pe * std::exp(-t / pe_t)) / sr_os;
    ph -= std::floor(ph);
    const double s = tri(std::sin(kTwoPi * ph) * g) * std::exp(-t / tau);
    scratch[i] = static_cast<float>(s);
  }

  // --- Filtre demi-bande de décimation (47 coefficients) et décimation.
  std::array<float, 47> hb{};
  build_halfband(hb);
  constexpr int hN = 47;
  constexpr int hc = (hN - 1) / 2;
  for (std::size_t i = 0; i < n; ++i) {
    double s = 0.0;
    const long b = static_cast<long>(2 * i) - hc;
    for (int j = 0; j < hN; ++j) {
      const long k = b + j;
      if (k >= 0 && static_cast<std::size_t>(k) < n2)
        s += static_cast<double>(hb[static_cast<std::size_t>(j)]) *
             static_cast<double>(scratch[static_cast<std::size_t>(k)]);
    }
    out[i] = static_cast<float>(s);
  }

  // --- layers() sur SR de base.
  double pk = 0.0;
  for (std::size_t i = 0; i < n; ++i) pk = std::max(pk, std::abs(static_cast<double>(out[i])));
  if (pk > 0.0 && std::isfinite(pk)) {
    for (std::size_t i = 0; i < n; ++i)
      out[i] = static_cast<float>(static_cast<double>(out[i]) / pk);
  } else {
    for (std::size_t i = 0; i < n; ++i) out[i] = 0.0f;
  }

  Mulberry32 rng(seed);

  // click = .25 : hp(2500, .7), 6 ms max, ajout bruit + composante carrée.
  if (kPclick > 0.0) {
    Biquad hp(Biquad::Type::Hp, 2500.0, 0.7, sr0);
    const double cg = kPclick * 1.3;
    const std::size_t N = std::min(n, static_cast<std::size_t>(std::ceil(sr0 * 0.006)));
    for (std::size_t i = 0; i < N; ++i) {
      const double t = static_cast<double>(i) / sr0;
      const double saw = std::fmod(t * 3200.0, 1.0) < 0.5 ? 0.6 : -0.6;
      const double add = (hp.run(rng.rnd()) * 0.7 + saw) * std::exp(-t / 0.0009) * cg;
      out[i] = static_cast<float>(static_cast<double>(out[i]) + add);
    }
  }

  // punch = .55
  if (kPpunch > 0.0) {
    const double k = kPpunch * 2.2;
    for (std::size_t i = 0; i < n; ++i) {
      const double t = static_cast<double>(i) / sr0;
      const double m = 1.0 + k * std::exp(-t / 0.014) -
                       k * 0.35 * std::min(1.0, t / 0.03) * std::exp(-t / 0.25);
      out[i] = static_cast<float>(static_cast<double>(out[i]) * m);
    }
  }

  // sat = .25 : tanh(o * d) / tanh(d), d = 1 + .25*9 = 3.25
  if (kPsat > 0.0) {
    const double d = 1.0 + kPsat * 9.0;
    const double dn = std::tanh(d);
    for (std::size_t i = 0; i < n; ++i)
      out[i] = static_cast<float>(std::tanh(static_cast<double>(out[i]) * d) / dn);
  }
  // crush = 0 : rien.

  // --- fin de render() : fondus, mesure de crête, RMS de début, gain cible.
  for (std::size_t i = 0; i < std::min<std::size_t>(n, 16); ++i)
    out[i] = static_cast<float>(static_cast<double>(out[i]) * (static_cast<double>(i) / 16.0));
  const std::size_t fe = std::min<std::size_t>(n, static_cast<std::size_t>(std::floor(sr0 * 0.02)));
  for (std::size_t i = 0; i < fe; ++i) {
    const std::size_t idx = n - 1 - i;
    out[idx] = static_cast<float>(static_cast<double>(out[idx]) * (static_cast<double>(i) / static_cast<double>(fe)));
  }

  double pk2 = 0.0;
  for (std::size_t i = 0; i < n; ++i) pk2 = std::max(pk2, std::abs(static_cast<double>(out[i])));
  std::size_t end = 0;
  for (std::size_t i = n; i-- > 0;) {
    if (std::abs(static_cast<double>(out[i])) > pk2 * 0.03) {
      end = i;
      break;
    }
  }
  const std::size_t nb = std::max<std::size_t>(
      1, std::min<std::size_t>(end + 1, static_cast<std::size_t>(std::floor(sr0 * 0.3))));
  double s2 = 0.0;
  for (std::size_t i = 0; i < nb; ++i) s2 += static_cast<double>(out[i]) * out[i];
  const double rms = std::sqrt(s2 / static_cast<double>(nb));
  const double tg = -12.0; // famille kick dans TGT
  if (pk2 > 0.0 && std::isfinite(pk2) && rms > 0.0) {
    const double gain = std::min(0.944 / pk2, std::pow(10.0, tg / 20.0) / rms);
    for (std::size_t i = 0; i < n; ++i)
      out[i] = static_cast<float>(static_cast<double>(out[i]) * gain);
  } else {
    for (std::size_t i = 0; i < n; ++i) out[i] = 0.0f;
  }
  return n;
}

} // namespace tambour::phase0
