#pragma once

#include <cstddef>
#include <cstdint>

namespace tambour::phase0 {

// Essai B : algorithme « fold » (piste 1 du kit par défaut) avec les réglages
// exacts de defKit().v[0] au commit c054e6a. Suréchantillonnage x2, filtre
// demi-bande 47 coefficients, couches clic/punch/saturation, normalisation.
// Seul cet algorithme et ce jeu de réglages sont couverts par la phase 0.
std::size_t fold_default_frames(int sample_rate);
std::size_t fold_default_scratch_frames(int sample_rate);

// Retourne le nombre d'échantillons mono écrits, ou 0 si un tampon est trop petit.
std::size_t render_fold_default(float* out,
                                std::size_t out_capacity,
                                float* scratch,
                                std::size_t scratch_capacity,
                                int sample_rate,
                                std::uint32_t seed = 1);

} // namespace tambour::phase0
