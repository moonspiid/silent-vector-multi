# SILENT VECTOR — MULTI (réseau local)

<p align="center">
  <img src="media/title-mobile.png" alt="Écran titre de Silent Vector" width="560">
</p>

<p align="center">
  <img src="media/coop-lan.png" alt="Salon multi avec l'adresse à partager" width="560">
</p>

Le même jeu d'infiltration, mais **à plusieurs, sur le même Wi-Fi** : 2 à 4
agents, un seul écran de jeu, pas de compte, rien à installer, rien qui passe
par internet.

Il s'agit d'une copie du jeu solo
[moonspiid/silent-vector](https://github.com/moonspiid/silent-vector) qui évolue
maintenant séparément. Le jeu solo n'est pas modifié.

## Comment jouer à plusieurs

1. **Sur un ordinateur** (celui qui héberge la partie), dans un terminal :

   ```bash
   python3 tools/net-server.py 12000
   ```

   Il affiche une adresse du genre `http://192.168.1.20:12000/`.

2. **Sur ce même ordinateur**, ouvrir cette adresse dans un navigateur et
   cliquer **HOST CO-OP**. Une bande bleue apparaît en haut avec l'adresse à
   partager.

3. **Les autres joueurs** (PC, iPhone, Android…) ouvrent la même adresse dans
   leur navigateur, cliquent **JOIN CO-OP**, tapent l'adresse affichée chez
   l'hôte (ex. `192.168.1.20:12000`) puis **CONNECT**.

4. L'hôte choisit la mission. Tout le monde part en même temps, au même point
   d'extraction.

Tous les appareils doivent être sur le même Wi-Fi. Aucun réglage de box, aucun
compte, aucune donnée envoyée ailleurs.

## Ce qui change à plusieurs

<p align="center">
  <img src="media/coop-mission.png" alt="Deux agents dans la même mission" width="560">
</p>

- La carte garde la même taille (52 × 36) : ce n'est pas une grande carte, mais
  plus d'agents dedans.
- Les gardes sont plus nombreux : environ 3 par joueur (6 en solo, 12 à 15 à
  4 joueurs).
- Les objectifs et les alarmes sont communs : ce qu'un agent déclenche est vu
  par tout le monde.
- Extinction commune : tous les agents vivants doivent être dans la zone
  d'extraction en même temps pour valider la mission.
- La difficulté ne baisse pas : un garde qui voit un agent tire sur celui-ci,
  les autres doivent couvrir.

## Commandes

| Action | Clavier / souris |
| --- | --- |
| Se déplacer | ZQSD / WASD / flèches |
| Viser | Souris |
| Tirer / frapper | Clic gauche |
| Recharger | R |
| Interagir (fouille, sabotage) | maintenir E, à l'arrêt |
| Changer d'arme | 1 couteau · 2 SD pistol · 3 MP5 · molette |
| Sprinter (bruyant) | Maj |
| S'accroupir (silencieux) | Ctrl ou C |
| Carte tactique | T, ou clic sur la mini-carte |
| Quitter la partie | Esc (retour au menu) |

Sur téléphone, le jeu est en **paysage**. Bâton à gauche pour se déplacer,
glisser ou appuyer à droite pour viser et tirer, boutons ACTION / RELOAD /
CROUCH / WEAPON / PAUSE.

Pas de pause en multi : la partie continue pour tout le monde. Esc ouvre la
carte tactique ; le bouton pause est sans effet (avec un message).

## Bon à savoir

- La partie tourne sur l'appareil de l'hôte. S'il ferme l'onglet ou change de
  fenêtre, le jeu se met en pause pour tout le monde. Gardez-le au premier plan.
- Si l'hôte quitte, la session se termine et les autres reviennent au menu.
- 4 joueurs maximum.
- La progression solo reste séparée : le multi ne débloque pas les missions du
  jeu solo.

## Missions

| # | Mission | Lieu |
| --- | --- | --- |
| 01 | KILO OUTPOST | poste avancé de milice |
| 02 | RADAR STATION | station radar côtière |
| 03 | THE VAULT | archives enterrées |
| 04 | HARBOR NIGHT | port à conteneurs |
| 05 | IRON BUNKER | bunker de commandement |
| 06 | THE CITADEL | QG forteresse |

## Sons et musique

Les sons sont synthétisés (WebAudio), sans fichier externe. Chaque mission a sa
musique, un peu plus forte quand un garde vous repère. SOUND / MUSIC sur
l'écran titre.

Musique : Kevin MacLeod (incompetech.com), licence Creative Commons Attribution
4.0 (https://creativecommons.org/licenses/by/4.0/).

## Technique

- HTML5 Canvas 2D, modules ES, aucune étape de build.
- Le serveur (`tools/net-server.py`, Python standard uniquement, zéro
  dépendance) sert les fichiers et relaie les messages en WebSocket.
- L'hôte simule la partie et envoie 20 instantanés par seconde ; chaque client
  envoie ses entrées 30 fois par seconde et interpole l'affichage.
- Les écarts de réseau sont lissés, l'épaisseur du trait reste identique.

## Vérifications

Les tests pilotent Chromium via `puppeteer-core`.

```bash
npm i puppeteer-core
NODE_PATH=./node_modules node tools/game.js      # partie solo complète
NODE_PATH=./node_modules node tools/ai.js        # bruit, alarme, poursuite
NODE_PATH=./node_modules node tools/touch.js     # tactile, paysage
NODE_PATH=./node_modules node tools/stages.js    # chargement des missions

# multi : lancer d'abord le serveur, puis
python3 tools/net-server.py 12021 &
COOP_URL=http://127.0.0.1:12021/ NODE_PATH=./node_modules node tools/coop.js
COOP_URL=http://127.0.0.1:12021/ NODE_PATH=./node_modules node tools/coop-mobile.js
```

`tools/shots.js` régénère les captures dans `tools/shots/` (non versionné).

Copyright © 2026 [moonspiid](https://twitter.com/moonspiid).
