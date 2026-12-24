#ifndef TAMBOUR_PHASE0_BRIDGE_H
#define TAMBOUR_PHASE0_BRIDGE_H

#ifdef __cplusplus
extern "C" {
#endif

// Retourne un objet JSON décrivant le benchmark C++ de phase 0.
// Le pointeur désigne une chaîne statique valable jusqu'au prochain appel.
// À appeler hors du fil de rendu audio.
const char *tambour_phase0_benchmark_json(void);

#ifdef __cplusplus
}
#endif

#endif
