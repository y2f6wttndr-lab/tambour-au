# Mesure de l’essai B sur iPad — 25 décembre 2026

Mesure transmise par le porteur du projet après lancement du benchmark dans
l’application conteneur **TAMBOUR AU · essai**.

## Appareil relevé par l’application

- Identifiant matériel : **`iPad11,6`** — iPad de 8e génération, Wi-Fi.
- Modèle générique : `iPad`.
- Version d’iPadOS : **26.7.4**.
- Cœurs logiques : **6**.
- Mémoire physique : **3 095 265 280 octets** (environ 2,88 Gio).

Ce n’est **pas l’iPad 7** cité comme référence de performance dans le brief.
La mesure établit une borne sur un appareil plus récent ; elle ne remplace pas
la mesure de la cible iPad 7.

## Sortie brute copiée de l’application

```text
appareil=iPad11,6 modele=iPad ios=26.7.4 coeurs=6 memoire=3095265280 octets
{"benchmark":"tambour-phase0-v1","sampleRate":48000,"fm":{"iterations":12,"msPerOneSecondAudio":8.1653,"cpuPercent1Track":0.817,"cpuPercent8TracksExtrapolated":6.532,"checksum":"c28f5828ff48a2c3"},"foldDrum":{"iterations":5,"frames":40606,"msPerRender":5.5819,"audioSecondsPerRender":0.845958,"realtimeMultiple":151.55,"checksum":"d8a7748dbacd998c"}}
```

## Lecture

- **FM par défaut, une note tenue, 48 kHz, 12 rendus de 1 s** :
  8,1653 ms par seconde d’audio, soit **0,817 % d’un cœur par piste**.
  L’extrapolation linéaire à huit pistes donne **6,532 %**, sans mesure d’un
  morceau complet. Le calcul ne couvre ni le graphe, ni les effets, ni la
  polyphonie de plusieurs notes, ni le séquenceur.
- **Batterie `fold`, piste 1 du kit par défaut, 5 rendus** : 5,5819 ms par
  génération d’un tampon de 0,845958 s, soit **151,55 fois le temps réel**.
- Les deux sommes de contrôle sont identiques à celles des exécutions locales
  et de la CI (`c28f5828ff48a2c3` pour FM, `d8a7748dbacd998c` pour `fold`).

## Validation et réserve

- **Confirmé par le porteur du projet** : **TAMBOUR AU: Sinus d’essai** est
  visible dans AUM et le sinus sort en stéréo (« OUI TOUT EST OK CA SORT EN
  STEREO », 25 décembre 2026).
- Le format 0 entrée / 2 sorties est vérifié par le test fumée macOS de la CI.
- La cible iPad 7 n’est pas mesurée ; cette réserve est consignée dans le
  rapport.
