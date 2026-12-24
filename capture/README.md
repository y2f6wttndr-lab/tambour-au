# Capture Safari/iPad de la phase 1

Page publiée : **<https://y2f6wttndr-lab.github.io/tambour-au/capture/>**

La page charge le moteur audio isolé de `reference/sources/moteur-audio/`, le
worklet figé et `moteur/batterie.js`. Elle rend dans **Safari sur l’iPad** :

- `native/drive` : `traitement.drive` (WaveShaper `2x`) ;
- `native/bbd` : `traitement.bbd` (délais, filtres, oscillateur LFO, pan) ;
- `native/reverb` : `traitement.reverb` (IR aléatoire + ConvolverNode) ;
- `native/tranche` : `traitement.tranche` (filtre, pan, gains, insertion) ;
- `fullmix/standard-fm` : le graphe standard complet, huit pistes actives,
  sources synthé en FM avec les réglages FM de l’application ;
- `fullmix/standard` : le mix standard d’origine (voix, FM, animal, nappe),
  conservé comme référence d’écoute.

## Pourquoi deux mixes

Dans le moteur JS, plusieurs voix aléatoires (nappe, animal, voix) partagent
`Math.random` dans la portée AudioWorklet. L’ordre de traitement de plusieurs
`AudioWorkletNode` n’est pas garanti par le navigateur. Le mix standard
d’origine n’est donc pas strictement reproductible d’un rendu à l’autre
(observé en Chrome : résidu de répétition autour de −35 dBFS). Ce n’est pas un
défaut du portage : c’est une propriété du moteur de référence.

La variante `fullmix/standard-fm` garde le graphe standard, les huit pistes et
tous les nœuds natifs, mais force les quatre sources synthé en FM avec les
défauts de l’application. Elle constitue la base déterministe de comparaison.
Le mix standard d’origine reste dans le manifeste avec `referenceOnly: true`.

## Défauts FM corrigés dans le harnais de capture

`sources/moteur-audio/20-sources-reglages.js` omet le champ `det` dans ses
opérateurs FM. Le calcul de fréquence devient alors `NaN` et la source FM est
silencieuse. La page fournit les valeurs complètes de
`02-reglages-par-defaut.js` (`det = 0`, etc.) via `options.reglages`, sans
modifier la référence figée. Ce point est consigné dans le rapport de phase 1.

## Mode d’emploi

1. Ouvrir l’URL ci-dessus dans **Safari sur l’iPad** (garder l’onglet au premier plan).
2. Appuyer sur **Lancer la capture**, puis attendre le message `TERMINÉ`.
3. Appuyer sur le bouton vert **Télécharger le ZIP** ; l’enregistrer dans Fichiers.
4. Le renvoyer sur le PC (AirDrop, iCloud Drive, etc.), par exemple dans
   `AUv3/captures/tambour-capture-safari-ipad.zip`.

Chaque cas est rendu deux fois. Le manifeste contient `bitExact`,
`repeatResidualDbfs` et `repeatWithinTolerance`. Les références Node
déterministes sont identiques octet pour octet ; pour les nœuds natifs du
navigateur, la répétabilité est vérifiée au seuil de −80 dBFS.

La page a été testée en amont dans Chrome headless 159 (Windows) : les quatre
natifs sont identiques bit pour bit ; `fullmix/standard-fm` a un résidu de
répétition d’environ −134 dBFS (non bit-exact mais très en dessous du seuil) ;
le mix standard d’origine est non répétable à cause du RNG partagé. La capture
de référence doit être refaite dans Safari/iPad, pas dans Chrome.
