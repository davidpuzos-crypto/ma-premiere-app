# html2canvas

Transforme un morceau de page en image, sur l'appareil. Il sert au Journal à préparer l'image à partager
(« Partager mon avancée », « Partager ma grille »). Rien n'est envoyé nulle part.

- Version : 1.4.1 (paquet npm `html2canvas`, fichier `dist/html2canvas.min.js`, sans modification)
- Licence : MIT (fichier `LICENSE`)
- Source : https://html2canvas.hertzen.com (code : https://github.com/niklasvh/html2canvas)

Ce fichier n'est chargé qu'à l'ouverture de la fenêtre de partage. Il est hébergé ici, et non pris sur un
serveur tiers, pour que l'image se prépare même là où ces serveurs sont bloqués.
Pour mettre à jour : remplacer le fichier par celui d'une version plus récente, puis relancer les tests
(`node tests/e2e.cjs`).

Empreinte SHA-256 :
e87e550794322e574a1fda0c1549a3c70dae5a93d9113417a429016838eab8cb  html2canvas.min.js
