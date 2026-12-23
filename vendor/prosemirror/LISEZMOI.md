# ProseMirror

Moteur d'édition de texte de Marijn Haverbeke, celui qu'utilisent de nombreux éditeurs en ligne. Il sert à
l'éditeur du Journal (« Écrire ») : saisie, mise en forme, annuler et rétablir, listes, tableaux, notes de bas
de page, rechercher et remplacer. Le texte reste dans le navigateur : ce moteur n'envoie rien nulle part.

- Licence : MIT (fichier `LICENSE`, la même pour tous les paquets ci-dessous)
- Source : https://prosemirror.net (code : https://github.com/ProseMirror)
- Paquets réunis dans `pm.js` :

- `prosemirror-state` 1.4.4
- `prosemirror-view` 1.45.0
- `prosemirror-model` 1.26.0
- `prosemirror-transform` 1.13.1
- `prosemirror-commands` 1.7.3
- `prosemirror-keymap` 1.2.3
- `prosemirror-history` 1.5.3
- `prosemirror-schema-list` 1.6.1
- `prosemirror-inputrules` 1.7.0
- `prosemirror-dropcursor` 1.8.4
- `prosemirror-gapcursor` 1.4.1
- `prosemirror-search` 1.1.2
- `prosemirror-tables` 1.8.5
- `orderedmap` 2.1.1
- `rope-sequence` 1.3.4
- `w3c-keyname` 2.2.8

`pm.js` n'est chargé qu'à l'ouverture de l'éditeur. C'est la réunion de ces paquets en un seul fichier, sans
modification de leur code :

```bash
npm install esbuild prosemirror-state prosemirror-view prosemirror-model prosemirror-transform prosemirror-commands prosemirror-keymap prosemirror-history prosemirror-schema-list prosemirror-inputrules prosemirror-dropcursor prosemirror-gapcursor prosemirror-search prosemirror-tables
```

```bash
npx esbuild entree.mjs --bundle --format=esm --minify --target=es2019 --legal-comments=none --outfile=pm.js
```

La première ligne de `pm.js` (le rappel de la licence) est ajoutée à la main après cette commande.
Pour mettre à jour : refaire ces deux commandes avec des versions plus récentes, remettre la première ligne,
puis relancer les tests (`node tests/core.test.mjs` et `node tests/e2e.cjs`).

Empreinte SHA-256 :
acbb86f2b363a820f98cc674cf5e8db54e8e6482bc95c7ca848ee44981dde27e  pm.js
