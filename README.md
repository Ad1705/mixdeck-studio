# MixDeck Studio — Simulateur de Platines DJ

Un logiciel complet de simulation de platines DJ conçu pour s'entraîner au mixage en soirée. Construit en **HTML5 / CSS3 / JavaScript ES Modules (Web Audio API + Canvas 2D)** avec un serveur local léger en **Python 3** (zéro dépendance à installer).

## Lancement rapide

**Prérequis :** Python 3 installé (aucune dépendance externe à installer).

### 1. Récupérer le projet
```bash
git clone https://github.com/Ad1705/mixdeck-studio.git
cd mixdeck-studio
```
*(Ou téléchargez le ZIP depuis GitHub via **Code → Download ZIP** puis décompressez le dossier.)*

### 2. Démarrer le logiciel
- **Linux / macOS** :
  ```bash
  ./start.sh
  ```
  *(ou `python3 server.py`)*
- **Windows** : double-cliquez sur `start.bat` *(ou lancez `python server.py` dans un terminal)*.

Puis ouvrez **http://127.0.0.1:8080** dans votre navigateur (Chrome, Firefox, Edge…).

## Fonctionnalités principales

- **2 Platines indépendantes (A & B)** :
  - **Plateaux Jog Wheel interactifs** : zone centrale vinyle pour le *Scratch* (avant & arrière) et le calage, bordure métallique pour le *Pitch Bend* temporaire, mode `VINYL` / `CDJ`, effet frein vinyle (`BRAKE`) et lecture inversée (`REV` / Censor).
  - **Formes d'onde parallèles 3 bandes (RGB)** synchronisées en temps réel avec grille rythmique (*Beatgrid*), zoom, et vue d'ensemble cliquable (*Needle Drop*).
  - **Détection automatique du BPM**, ajustement `÷2 / ×2`, `TAP BPM`, fader de **Pitch** (`±8%`, `±16%`, `±50%`), boutons `±BEND` et **SYNC** (tempo + phase).
  - **Transport CDJ authentique** : `PLAY/PAUSE`, `CUE` (pose de repère + maintien pour pré-écoute temporaire).
  - **8 Hot Cues** colorés par platine (clic gauche = poser/sauter, clic droit ou `Shift`+clic = effacer).
  - **Boucles (Loops)** automatiques synchronisées au BPM (`¼`, `½`, `1`, `2`, `4`, `8` temps) + boucles manuelles `IN / OUT / EXIT / ÷2 / ×2`.
- **Table de mixage 2 voies (style DJM)** :
  - **TRIM (Gain)**, **EQ 3 bandes** (`HIGH`, `MID`, `LOW`) avec boutons **KILL (`K`)** pour des échanges de basses nets.
  - **Filtre Color FX** bipolaire par voie (Passe-Bas à gauche, Passe-Haut à droite).
  - **Faders de volume**, **VU-mètres LED** par voie et **Master stéréo L/R** avec limiteur intégré.
  - **Crossfader** avec courbes sélectionnables (`MIX` puissance constante, `LIN` linéaire, `CUT` scratch) et mode inversé (`REV`).
  - **Pré-écoute Casque (PFL)** par voie avec balance `CUE/MST`, volume casque et mode **SPLIT MONO** (Master à gauche, Pré-écoute à droite pour câble splitter DJ).
  - **Rack Beat FX** assignable (Platine A, Platine B ou Master) : *Echo (Delay synchro BPM)*, *Reverb*, *Flanger*, *Bitcrusher*, *Auto-Filter*.
  - **4 Pads Sampler DJ** : *Airhorn*, *Riser*, *Sub Drop*, *Laser*.
- **Mode Entraînement & Enregistrement** :
  - **Indicateur de Phase A/B** pour apprendre à aligner les kicks.
  - **Mode Aveugle (🎧)** qui masque les BPM, la grille rythmique et désactive `SYNC` pour s'entraîner 100% à l'oreille.
  - **Enregistreur de Mix (`REC`)** qui capture le Master et télécharge automatiquement votre session en `.webm`.
- **Bibliothèque intégrée, Clés USB & Compatibilité Rekordbox** :
  - **6 pistes électroniques de démonstration** synthétisées directement en audio (Deep House, Techno, Nu-Disco, Melodic House, Tech House, Afro House) pour pratiquer dès le lancement.
  - **Clés USB détectées automatiquement** (bouton **🔌 USB / Rekordbox**) + sélecteur de dossier / chemin manuel.
  - **Compatibilité Rekordbox complète** :
    - **Clés USB CDJ / Device Library** (`PIONEER/rekordbox/export.pdb` + `PIONEER/USBANLZ/*.DAT/.EXT`) : retrouve vos Playlists, BPM, Tonalités, Beatgrids, Hot Cues A–H (avec couleurs), Memory Cues et Boucles.
    - **Clés USB Device Library Plus** (CDJ-3000 / Opus Quad / Rekordbox 7 — `exportLibrary.db` + `USBANLZ`) : lit la base SQLite ou récupère automatiquement tous les morceaux + BPM/Beatgrid/Hot Cues/Boucles via l'index `USBANLZ`.
    - **Import & Export `rekordbox.xml`** : importez votre collection/playlists ou exportez les Hot Cues & Boucles créés dans MixDeck Studio pour les réimporter dans Rekordbox.
  - **Streaming SoundCloud (API Officielle OAuth 2.1)** : cliquez sur **☁️ SoundCloud** pour connecter votre application SoundCloud (gratuite sur `soundcloud.com/you/apps`), rechercher des morceaux, coller une URL de piste/playlist SoundCloud ou charger vos **Likes & Playlists** — le flux audio est lu en streaming en mémoire vive (sans rien télécharger sur le disque) avec toutes les fonctions DJ actives (BPM, Waveform, EQ, Filtre, Loops, Scratch, FX).
  - **Support AIFF (`.aiff`, `.aif`, `.aifc`)** en plus de `.mp3`, `.wav`, `.ogg`, `.flac`, `.m4a` (conversion serveur + décodeur intégré navigateur).
