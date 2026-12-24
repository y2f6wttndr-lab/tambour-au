#include "tambour/phase0_fm.hpp"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstdint>
#include <limits>

namespace tambour::phase0 {
namespace {

constexpr double kPi = 3.141592653589793238462643383279502884;
constexpr double kTwoPi = 2.0 * kPi;
constexpr std::size_t kBlock = 128;

double clampd(double x, double a, double b) {
  return x < a ? a : (x > b ? b : x);
}

double st2r(double semitones) { return std::pow(2.0, semitones / 12.0); }

struct Adsr {
  double v = 0.0;
  int s = 0;
  double dk = -1.0;
  double dc = 0.0;
  double rk = -1.0;
  double rc = 0.0;

  static double coef(double t, double sr) {
    return 1.0 - std::exp(-4.6 / (std::max(0.0005, t) * sr));
  }
  void on(bool leg) {
    if (!leg || s == 0 || s == 4) s = 1;
  }
  void off() {
    if (s != 0) s = 4;
  }
  double tick(double a, double d, double sus, double r, double sr) {
    switch (s) {
      case 1:
        v += 1.0 / (std::max(0.0005, a) * sr);
        if (v >= 1.0) {
          v = 1.0;
          s = 2;
        }
        break;
      case 2:
        if (d != dk) {
          dk = d;
          dc = coef(d, sr);
        }
        v += (sus - v) * dc;
        if (std::abs(v - sus) < 1e-4) {
          v = sus;
          s = 3;
        }
        break;
      case 3:
        v = sus;
        break;
      case 4:
        if (r != rk) {
          rk = r;
          rc = coef(r, sr);
        }
        v += (0.0 - v) * rc;
        if (v < 1e-4) {
          v = 0.0;
          s = 0;
        }
        break;
      default:
        break;
    }
    return v;
  }
};

// Port direct de Filt (worklet.js, lignes 472-486). Toutes les branches sont
// présentes ; l'essai B n'utilise que le passe-bas (type 0).
struct Filt {
  static constexpr std::size_t kBufCap = 4804 + 8; // 96 kHz / 20 + marge
  double i1 = 0.0, i2 = 0.0, j1 = 0.0, j2 = 0.0;
  double g = 0.5, k = 1.4;
  double a1 = 0.0, a2 = 0.0, a3 = 0.0;
  double b1 = 0.0, b2 = 0.0, b3 = 0.0;
  std::array<float, kBufCap> buf{};
  std::size_t w = 0;
  double cl = 0.0, fb = 0.0, d = 0.5;
  double N = 100.0;
  int type = 0;

  void set(int t, double fc, double res, double f0, double sr) {
    type = t;
    fc = clampd(fc, 16.0, sr * 0.45);
    if (t == 3 || t == 4) {
      N = std::min(sr / 20.0, std::max(2.0, sr / f0));
      fb = (t == 3 ? 1.0 : -1.0) * std::min(0.985, res * 0.99);
      d = std::min(0.99, fc / (sr * 0.25));
      return;
    }
    g = std::tan(kPi * fc / sr);
    k = (t == 5) ? 2.0 - 1.97 * res : 2.0 - 1.96 * res;
    a1 = 1.0 / (1.0 + g * (g + k));
    a2 = g * a1;
    a3 = g * a2;
    if (t == 6) {
      const double k2 = 1.414;
      const double a1b = 1.0 / (1.0 + g * (g + k2));
      b1 = a1b;
      b2 = g * a1b;
      b3 = g * b2;
      k = 2.0 - 1.6 * res;
      a1 = 1.0 / (1.0 + g * (g + k));
      a2 = g * a1;
      a3 = g * a2;
    }
  }

  double run(double x) {
    if (type == 3 || type == 4) {
      const long L = static_cast<long>(buf.size());
      const long n = static_cast<long>(N);
      long rp = static_cast<long>(w) - n;
      while (rp < 0) rp += L;
      const long i0 = rp;
      const double u = static_cast<double>(rp - i0);
      const double y0 = buf[static_cast<std::size_t>(i0 % L)];
      const double y1 = buf[static_cast<std::size_t>((i0 + 1) % L)];
      const double dl = y0 + (y1 - y0) * u;
      cl += d * (dl - cl);
      const double y = x + fb * cl;
      buf[w] = static_cast<float>(y);
      w = (w + 1) % buf.size();
      return y * 0.6;
    }
    if (type == 5) x = std::tanh(x * 1.4);
    const double v3 = x - i2;
    const double v1 = a1 * i1 + a2 * v3;
    const double v2 = i2 + a2 * i1 + a3 * v3;
    i1 = 2.0 * v1 - i1;
    i2 = 2.0 * v2 - i2;
    if (type == 5) {
      i1 = std::tanh(i1);
      return v2;
    }
    if (type == 1) return x - k * v1 - v2;
    if (type == 2) return v1 * k * 0.8;
    if (type == 6) {
      const double w3 = v2 - j2;
      const double w1 = b1 * j1 + b2 * w3;
      const double w2 = j2 + b2 * j1 + b3 * w3;
      j1 = 2.0 * w1 - j1;
      j2 = 2.0 * w2 - j2;
      return w2;
    }
    return v2;
  }
};

struct FmOp {
  double ratio = 1.0;
  int fix = 0;
  double fhz = 440.0;
  double det = 0.0;
  double lvl = 0.8;
  double a = 0.002;
  double d = 0.5;
  double s = 0.5;
  double r = 0.3;
  double fb = 0.0;
  double vel = 0.3;
  int wave = 0;
};

struct FmParams {
  double gain = 1.0;
  double pan = 0.0;
  double vel = 0.8;
  int alg = 0;
  double bright = 1.0;
  double ks = 0.3;
  double atk = 0.001;
  double dec = 1.0;
  double sus = 1.0;
  double rel = 0.3;
  double a2 = 0.01, d2 = 0.4, s2 = 0.0, r2 = 0.3;
  int ftype = 0;
  double cut = 18000.0;
  double res = 0.0;
  int keytrk = 0;
  std::array<FmOp, 4> ops;

  FmParams() {
    ops[0].ratio = 1.0; ops[0].lvl = 0.9; ops[0].d = 0.8; ops[0].s = 0.5;
    ops[1].ratio = 2.0; ops[1].lvl = 0.5; ops[1].d = 0.3; ops[1].s = 0.2; ops[1].vel = 0.6;
    ops[2].ratio = 3.0; ops[2].lvl = 0.3; ops[2].d = 0.4; ops[2].s = 0.2;
    ops[3].ratio = 1.0; ops[3].lvl = 0.25; ops[3].fb = 0.3; ops[3].d = 0.3; ops[3].s = 0.1;
  }
};

// FMALG du worklet. -1 termine la liste.
constexpr int kMod[8][4][2] = {
    {{1, -1}, {2, -1}, {3, -1}, {-1, -1}},
    {{1, -1}, {2, 3}, {-1, -1}, {-1, -1}},
    {{1, 2}, {-1, -1}, {3, -1}, {-1, -1}},
    {{1, 2}, {3, -1}, {3, -1}, {-1, -1}},
    {{1, -1}, {-1, -1}, {3, -1}, {-1, -1}},
    {{3, -1}, {3, -1}, {3, -1}, {-1, -1}},
    {{-1, -1}, {-1, -1}, {3, -1}, {-1, -1}},
    {{-1, -1}, {-1, -1}, {-1, -1}, {-1, -1}},
};
constexpr int kModCount[8][4] = {
    {1, 1, 1, 0}, {1, 2, 0, 0}, {2, 0, 1, 0}, {2, 1, 1, 0},
    {1, 0, 1, 0}, {1, 1, 1, 0}, {0, 0, 1, 0}, {0, 0, 0, 0},
};
constexpr int kCar[8][4] = {
    {0, -1, -1, -1}, {0, -1, -1, -1}, {0, -1, -1, -1}, {0, -1, -1, -1},
    {0, 2, -1, -1}, {0, 1, 2, -1}, {0, 1, 2, -1}, {0, 1, 2, 3},
};

double fmWave(int wave, double x) {
  switch (wave) {
    case 0: return std::sin(x);
    case 1: { const double s = std::sin(x); return s > 0.0 ? s : 0.0; }
    case 2: return std::abs(std::sin(x));
    case 3: { const double s = std::sin(x); return std::cos(x) > 0.0 ? s : 0.0; }
    default: return std::sin(x);
  }
}

struct FmVoice;

struct FmEngine {
  std::array<double, 4> ph{};
  std::array<double, 4> o{};
  std::array<std::array<double, 2>, 4> fb{};
  std::array<Adsr, 4> env{};
  std::array<int, 4> isC{};
  std::array<double, 4> dr{};
  int drOk = 0;
  double ks = 1.0;

  void noteOn(bool leg) {
    if (!leg) {
      for (int i = 0; i < 4; ++i) env[i].v = 0.0;
    }
    for (int i = 0; i < 4; ++i) env[i].on(leg);
  }
  void noteOff() {
    for (int i = 0; i < 4; ++i) env[i].off();
  }
  void ctrl(const FmParams& p, int note) {
    ks = std::pow(2.0, -(p.ks) * static_cast<double>(note - 60) / 24.0);
    const int a = p.alg & 7;
    for (int i = 0; i < 4; ++i) {
      int c = 0;
      for (int j = 0; j < 4 && kCar[a][j] >= 0; ++j)
        if (kCar[a][j] == i) c = 1;
      isC[i] = c;
      dr[i] = std::pow(2.0, p.ops[i].det / 1200.0) * p.ops[i].ratio;
    }
    drOk = 1;
  }
  double tick(const FmParams& p, int note, double vel, double f, double sr) {
    if (!drOk) ctrl(p, note);
    const int a = p.alg & 7;
    for (int i = 3; i >= 0; --i) {
      const FmOp& op = p.ops[i];
      const double e = env[i].tick(op.a * ks, op.d * ks, op.s, op.r * ks, sr);
      const double fr = op.fix ? op.fhz : f * dr[i];
      ph[i] += kTwoPi * fr / sr;
      if (ph[i] > kTwoPi * 1e3) ph[i] -= kTwoPi * 1e3;
      double m = 0.0;
      for (int q = 0; q < kModCount[a][i]; ++q) m += o[kMod[a][i][q]] * 7.0;
      const double fbv = op.fb * (fb[i][0] + fb[i][1]) * 0.5 * 3.2;
      const double lv = op.lvl * (1.0 - op.vel + op.vel * vel) * (isC[i] ? 1.0 : p.bright);
      const double y = fmWave(op.wave, ph[i] + m + fbv) * e * lv;
      fb[i][1] = fb[i][0];
      fb[i][0] = y;
      o[i] = y;
    }
    double out = 0.0;
    int carriers = 0;
    for (; carriers < 4 && kCar[a][carriers] >= 0; ++carriers) out += o[kCar[a][carriers]];
    return out / std::sqrt(static_cast<double>(carriers));
  }
};

struct FmVoice {
  int note = 60;
  double vel = 1.0;
  double vt = 0.0;
  double semi = 60.0;
  double cs = 0.0;
  double fx = std::numeric_limits<double>::quiet_NaN();
  double fq = 0.0;
  double gl = 0.7071067811865476;
  double gr = 0.7071067811865476;
  double vg = 1.0;
  double gain = 1.0;
  Adsr env;
  Adsr env2;
  Filt fl;
  Filt fr;
  FmEngine fm;

  void start(int n, double v, double sr) {
    note = n;
    vel = v;
    vt = 0.0;
    semi = static_cast<double>(n);
    cs = 0.0;
    fx = std::numeric_limits<double>::quiet_NaN();
    gl = gr = 0.70710678118654752440;
    env.on(false);
    env2.on(false);
    fm.noteOn(false);
    fq = 440.0 * st2r(semi - 69.0);
    (void)sr;
  }
};

struct Leveler {
  double pw = std::pow(10.0, -1.8);
  double lg = 1.0;
  const double target = std::pow(10.0, -1.8);

  void apply(float* L, float* R, std::size_t n, double lev) {
    double s2 = 0.0;
    for (std::size_t i = 0; i < n; ++i) s2 += static_cast<double>(L[i]) * L[i] + static_cast<double>(R[i]) * R[i];
    const double p = s2 / (2.0 * static_cast<double>(n));
    if (p > 1e-7) {
      const double factor = (p > pw * lg * lg) ? 0.06 : 0.004;
      pw += (p - pw) * factor;
    }
    double g = std::sqrt(target / std::max(pw, 1e-9));
    g = g < 0.5 ? 0.5 : (g > 3.0 ? 3.0 : g);
    g = 1.0 + (g - 1.0) * lev;
    const double g0 = lg;
    lg += (g - lg) * (g < lg ? 0.08 : 0.01);
    for (std::size_t i = 0; i < n; ++i) {
      const double k = g0 + (lg - g0) * static_cast<double>(i) / static_cast<double>(n);
      L[i] = static_cast<float>(static_cast<double>(L[i]) * k);
      R[i] = static_cast<float>(static_cast<double>(R[i]) * k);
    }
    for (std::size_t i = 0; i < n; ++i) {
      float a = L[i];
      float b = R[i];
      L[i] = a > 1.5f ? 1.5f : (a < -1.5f ? -1.5f : a);
      R[i] = b > 1.5f ? 1.5f : (b < -1.5f ? -1.5f : b);
      if (std::isnan(a)) L[i] = 0.0f;
      if (std::isnan(b)) R[i] = 0.0f;
    }
  }
};

} // namespace

void render_fm_default(float* left,
                       float* right,
                       std::size_t frame_count,
                       int sample_rate,
                       int note,
                       double velocity) {
  const double sr = static_cast<double>(sample_rate);
  FmParams p;
  FmVoice v;
  v.start(note, velocity, sr);
  v.fm.ctrl(p, note);
  Leveler level;

  std::array<float, kBlock> L{};
  std::array<float, kBlock> R{};
  std::size_t written = 0;

  while (written < frame_count) {
    L.fill(0.0f);
    R.fill(0.0f);
    for (std::size_t i = 0; i < kBlock; ++i) {
      if (v.cs <= 0.0) {
        v.cs = 16.0;
        const double pn = 0.0;
        v.gl = std::cos((pn + 1.0) * kPi / 4.0);
        v.gr = std::sin((pn + 1.0) * kPi / 4.0);
        v.vg = 1.0 - p.vel + p.vel * velocity;
        const double kt = 0.0;
        const double fc = p.cut * std::pow(2.0, kt);
        v.fl.set(p.ftype, fc, p.res, v.fq, sr);
      }
      v.cs -= 1.0;
      v.vt += 1.0 / sr;
      const double fx = v.semi - 69.0;
      if (fx != v.fx) {
        v.fx = fx;
        v.fq = 440.0 * st2r(fx);
      }
      const double f = v.fq;
      const double e = v.env.tick(p.atk, p.dec, p.sus, p.rel, sr);
      (void)v.env2.tick(p.a2, p.d2, p.s2, p.r2, sr);
      const double g = e * v.vg * p.gain;
      const double s = v.fl.run(v.fm.tick(p, note, velocity, f, sr)) * g;
      L[i] = static_cast<float>(static_cast<double>(L[i]) + s * v.gl);
      R[i] = static_cast<float>(static_cast<double>(R[i]) + s * v.gr);
    }
    level.apply(L.data(), R.data(), kBlock, 1.0);
    const std::size_t n = std::min(kBlock, frame_count - written);
    std::copy_n(L.data(), n, left + written);
    std::copy_n(R.data(), n, right + written);
    written += n;
  }
}

} // namespace tambour::phase0
