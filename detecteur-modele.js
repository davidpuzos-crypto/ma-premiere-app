/* ============================================================
   LE MODÈLE DU DÉTECTEUR : ses fichiers, leurs empreintes, ses seuils. Écrit par outils/monter.py : ne pas modifier à la main.
   Changer le modèle, le nettoyage ou la découpe (decoupe.js) change les notes : les seuils se règlent de nouveau, tous ensemble.
============================================================ */
/** Le modèle et la découpe avec lesquels les seuils ont été réglés (VERSION de decoupe.js). */
export const MODEL = 'ProseGuard petit, 4 bits, vocabulaire français';
export const CUTTING = 1;
/** Le cache du navigateur qui garde ces fichiers, à part de ceux du site. À laisser dans la liste de sw.js. */
export const BOX = 'journal-de-bord-detecteur';
/** Dans le dossier detecteur/. bytes : une fois décompressés. */
export const FILES = [
  { role: 'code', path: 'moteur.mjs', bytes: 77024,
    sha256: '51bd7168175767324ab0acfcfc4ca94a096a3826e3ebac9ccc4f195eb865f8dd' },
  { role: 'engine', path: 'moteur.wasm', bytes: 14848852,
    sha256: '4b884c203b0fa48d057be3332c65513ff85aa3c5bddd6946acc0fab7ecda001d' },
  { role: 'words', path: 'mots.txt', bytes: 517277,
    sha256: '62c3e890fad43b87c05117d4e25cd411dfd41564699bdd8df096964cec1b6573' },
  { role: 'model', path: 'modele.onnx', bytes: 39319166,
    sha256: '9ee3da8c51095b271698d836c5efe48331a34d8292e333e5fd7e405077510446' },
];
/** Le plus long texte que lit le modèle, en morceaux de mots : un passage de 400 mots en fait 560 environ. */
export const TOKENS = 768;
/** Au-dessus de `fort`, au-dessus de `relire`, pour un passage d'au moins `from` mots. */
export const LEVELS = [
  { from: 150, fort: 2.47, relire: 1.29 },
  { from: 220, fort: 2.34, relire: 1.16 },
  { from: 300, fort: 2.07, relire: 0.89 },
];
