# Styles de citation et langue (CSL)

Cinq styles et les mots français du projet Citation Style Language (https://citationstyles.org), lus par `../citeproc`.

- Licence : Creative Commons Attribution, partage dans les mêmes conditions 3.0 (CC BY-SA 3.0, fichier `LICENSE`,
  https://creativecommons.org/licenses/by-sa/3.0/). Les auteurs de chaque style sont nommés en tête de son fichier.
- Source : https://github.com/citation-style-language/styles et https://github.com/citation-style-language/locales
  (les styles sont ceux que sert https://www.zotero.org/styles), pris en décembre 2026.

| Fichier | Dans le Journal (`STYLES`, bib.js) | Mis à jour par ses auteurs le |
|---|---|---|
| `universite-de-montreal-apa.csl` | APA, en français | 18 mai 2025 |
| `iso690-author-date-fr.csl` | ISO 690, auteur et date | 27 novembre 2023 |
| `universite-libre-de-bruxelles-histoire.csl` | Notes en bas de page | 12 février 2021 |
| `ieee.csl` | Numéros entre crochets | 6 décembre 2026 |
| `nlm-citation-sequence.csl` | Numéros entre parenthèses (Vancouver) | 29 mars 2026 |
| `locales-fr-FR.xml` | Les mots français (« et », « consulté le »…) | 18 octobre 2025 |

Les fichiers ne sont pas modifiés. Seul le style choisi est chargé, et seulement quand un texte cite. Reçu une fois, il
est gardé d'une version du Journal à l'autre (`sw.js`) : **un fichier changé doit donc changer de dossier** (le nom du
dossier est le mois où les fichiers ont été pris).

Pour mettre à jour : prendre les fichiers à jour, les ranger dans un nouveau dossier, changer son nom dans `bib.js`
(`CSL_DIR`), retirer l'ancien, puis relancer les tests (`node tests/core.test.mjs` compare chaque style au signe près).

Empreintes SHA-256 :
eadb32bd5fd1fd94bd11a0bb415de7bb166677966e97b11603253d66925a2d55  2026-12/ieee.csl
96c6ef3c6e30dd64151426572d5ac051bfe6494cd680b15bfec1e188ba9e2dbb  2026-12/iso690-author-date-fr.csl
bd6820660e6a4dab73bfd48df7348320708263b413c06fdd2e5445bcdf788bfb  2026-12/locales-fr-FR.xml
3bcebfe5ac07cba3d17716e77e6ded213435fba77ceb28a55e8e39f1eb9d2dfd  2026-12/nlm-citation-sequence.csl
0fbc3e455dacd3f29cfbc8071798c925777b17f1c8d2915bd5dc130675990708  2026-12/universite-de-montreal-apa.csl
1b70ec7ce1eef60a326ffb646abac05cf71d2c1c13eb75ae735caec2475166da  2026-12/universite-libre-de-bruxelles-histoire.csl
