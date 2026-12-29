# Installer les signalements

Le jeu envoie ses rapports à un script Google (Apps Script), gratuit, qui crée une issue dans ce dépôt.
À faire une seule fois, en 10 minutes environ. Les noms des menus peuvent changer un peu.

## 1. Le jeton GitHub

1. Ouvrir <https://github.com/settings/personal-access-tokens/new> (jeton « fine-grained »).
2. **Token name** : `signalements trictrac`. **Expiration** : la plus longue proposée (noter la date).
3. **Repository access** : « Only select repositories », puis `grandtrictrac` seulement.
4. **Permissions** → Repository permissions → **Issues : Read and write**. Rien d'autre
   (« Metadata : Read-only » s'ajoute tout seul).
5. « Generate token », et copier le jeton (`github_pat_…`) : GitHub ne le montre qu'une fois.

Ce jeton ne va que dans Apps Script (étape 2) : ni dans le dépôt, ni dans une conversation.

## 2. Le script

1. Sur <https://script.google.com>, « Nouveau projet » ; le nommer par exemple « Signalements trictrac ».
2. Remplacer tout le contenu de `Code.gs` par celui du fichier [Code.gs](Code.gs), et enregistrer.
3. Roue dentée « Paramètres du projet » → « Propriétés du script » → ajouter `GITHUB_TOKEN`, avec le jeton
   comme valeur, et enregistrer.
4. De retour dans l'éditeur, choisir la fonction **`essai`** dans la barre du haut, puis « Exécuter ».
   Google demande des autorisations. S'il affiche « Google n'a pas validé cette application », c'est
   normal pour un script personnel : « Paramètres avancés », puis « Accéder à… ».
5. Une issue « [Bug] Essai du script » doit apparaître dans le dépôt : la fermer. Sinon, le journal
   d'exécution dit ce qui ne va pas.

## 3. Le déploiement

1. « Déployer » → « Nouveau déploiement » → roue dentée → **Application Web**.
2. « Exécuter en tant que » : **moi**. « Qui a accès » : **tout le monde** (et non « tous les utilisateurs
   disposant d'un compte Google »).
3. « Déployer », puis copier l'adresse de l'application Web, qui finit par `/exec`. Ouverte dans un
   navigateur, elle doit répondre `"jeton":true,"actif":true`.
4. Mettre cette adresse dans `RAPPORT_URL`, en haut de `js/rapport.js`. Elle n'est pas secrète. Le bouton
   apparaît dans le jeu dès que cette version est en ligne.

## Ensuite

- **Tout couper** : propriété du script `ACTIF` à `non`. Effet immédiat, sans redéployer.
- **Changer le plafond** (20 signalements par jour) : propriété `PLAFOND`.
- **Jeton expiré** : en refaire un et remplacer `GITHUB_TOKEN`. En attendant, les jeux des joueurs gardent
  leurs rapports (30 jours au plus) et les renvoient.
- **Modifier le script** : recoller `Code.gs`, puis « Déployer » → « Gérer les déploiements » → crayon →
  Version : « Nouvelle version ». L'adresse ne change pas. Un « Nouveau déploiement » en donnerait une autre.
- **Voir les erreurs** : « Exécutions », dans la barre de gauche d'Apps Script.

Google ne donne pas l'adresse IP de l'appelant : le plafond est global, pas par personne.
