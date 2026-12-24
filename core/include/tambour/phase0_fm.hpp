#pragma once

#include <cstddef>

namespace tambour::phase0 {

// Essai B, strictement limité à la voix FM par défaut du commit c054e6a :
// note tenue, polyphonie 1, filtre passe-bas, niveleur par blocs de 128.
// Les modulations (LFO/matrice/glide) et les changements de paramètres ne sont
// pas couverts par cet essai de phase 0. Ce n'est pas le cœur de production.
void render_fm_default(float* left,
                       float* right,
                       std::size_t frame_count,
                       int sample_rate,
                       int note = 60,
                       double velocity = 1.0);

} // namespace tambour::phase0
