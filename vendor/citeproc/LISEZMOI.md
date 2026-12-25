# citeproc-js

Le moteur qui met les citations en forme, celui de Zotero. Il sert à l'éditeur : à partir de la fiche d'un livre ou
d'un article et d'un style (dossier `../csl`), il écrit « (Dupont, 2020, p. 45) », la note de bas de page ou le
numéro, et la bibliographie. Tout se passe sur l'appareil, sans rien envoyer.

- Version : 2.5.0 (paquet npm `citeproc`, fichier `citeproc_commonjs.js`)
- Auteur : Frank Bennett, © 2009-2019
- Licence : CPAL 1.0 ou AGPL 3, au choix (fichier `LICENSE`). Le Journal l'utilise sous la **CPAL 1.0**
  (texte entier : `CPAL-1.0.txt`).
- Code source sous licence CPAL 1.0 : https://github.com/juris-m/citeproc-js

Le fichier n'est pas modifié. Il n'est chargé que lorsqu'un texte cite, dans un ouvrier (`cite-worker.js`, à la racine) :
la frappe n'attend jamais le calcul. Reçu une fois, il est gardé d'une version du Journal à l'autre (`sw.js`), et sert
hors ligne. C'est pourquoi **le numéro de version est dans le chemin** : un fichier changé change d'adresse.

Pour mettre à jour : `npm pack citeproc`, ranger le nouveau fichier et sa licence dans un dossier à son numéro, changer
l'adresse dans `bib.js` (`ENGINE`), retirer l'ancien dossier, puis relancer les tests (`node tests/core.test.mjs`, qui
vérifie les cinq styles au signe près, et `ONLY="Citations" node tests/e2e.cjs`).

Empreinte SHA-256 :
5c35342927798f82c8e080aab28432005bf7c146317355e180e43266f222a1ef  2.5.0/citeproc_commonjs.js
