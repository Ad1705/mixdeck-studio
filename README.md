# MixDeck Studio — Simulateur de Platines DJ

Un logiciel complet de simulation de platines DJ conçu pour s'entraîner au mixage en soirée. Construit en **HTML5 / CSS3 / JavaScript ES Modules (Web Audio API + Canvas 2D)** avec un serveur local léger en **Python 3** (zéro dépendance à installer).

## Application de bureau native (Linux & Windows)

MixDeck Studio fonctionne comme une **vraie application de bureau autonome** (fenêtre native sans barre d'adresse ni navigateur web, moteur audio/USB embarqué qui s'arrête instantanément à la fermeture de la fenêtre).

### 1. Récupérer le projet
```bash
git clone https://github.com/Ad1705/mixdeck-studio.git
cd mixdeck-studio
```
*(Ou téléchargez le ZIP depuis GitHub via **Code → Download ZIP** puis décompressez le dossier.)*

### 2. Installer & lancer l'application native
- **Linux (GTK3 + WebKit2GTK 4.1 natif)** :
  ```bash
  ./install-desktop.sh
  ```
  Ajoute **MixDeck Studio** avec son icône dans votre menu d'applications. Vous pouvez aussi le lancer directement via `./start.sh` *(ou compiler un exécutable unique `dist/MixDeckStudio` avec `./build-linux-app.sh`)*.  
  *(Pour désinstaller : `./install-desktop.sh --uninstall`.)*
- **Windows (10 / 11 — Fenêtre Win32 native + Edge WebView2)** :
  1. Double-cliquez sur **`install-windows.bat`** *(installe automatiquement `pywebview` dans `.venv-app` et crée les raccourcis **Menu Démarrer** + **Bureau**, sans navigateur ni terminal)*.
  2. Pour générer un fichier **`MixDeckStudio.exe`** 100 % autonome (partageable sans Python) : double-cliquez sur **`build-windows-exe.bat`**.
  3. Pour désinstaller les raccourcis : double-cliquez sur **`uninstall-windows.bat`**.

*(Un mode serveur classique reste optionnellement disponible via `./start.sh --web` ou `start.bat --web`.)*

## Fonctionnalités principales

- **9 Modèles de Platines célèbres avec placement physique authentique des boutons (changement en 1 clic sans couper la musique)** :
  - **🎛️ Pioneer DDJ-200** *(Minimal)* : boutons ronds `CUE`/`PLAY` en bas à gauche du Jog Wheel, Pitch à droite, grands Jog Wheels, EQ 3 bandes & Crossfader.
  - **💿 Numark Mixtrack 3 / Pro 3** *(Serato)* : longs *Pitch Faders* 100mm en miroir, grands plateaux métalliques, barre Transport Serato (`SYNC / CUE / PLAY`) & 8 Pads `2×4`.
  - **🎚️ Pioneer DDJ-REV1** *(Battle / Scratch)* : **Pitch Fader horizontal tout en haut** façon platines vinyles Battle, grand Jog Scratch, `CUE`/`PLAY` ronds, Stems & 8 Pads `2×4`.
  - **🟡 Hercules DJControl Inpulse 500** : finition métal doré, Pitch en miroir, Boucles, Stems, Filtre & 8 Pads `2×4` (profil MIDI dédié inclus).
  - **🥁 Roland DJ-202** *(Serato)* : look AIRA vert/ambre, **Sampler 8 Pads** (esprit TR-808/909) mis en avant, Stems & 8 Hot Cues (profil MIDI dédié inclus).
  - **🎧 Pioneer DDJ-FLX4 / 400** *(Club — par défaut)* : Boucles au-dessus du Jog, `CUE`/`PLAY` ronds en bas à gauche, Pitch à droite sur les 2 platines, 4 Pads Performance, Filtre & Beat FX.
  - **🚀 AlphaTheta / Pioneer DDJ-GRV6** : ergonomie club CDJ-3000 avec **Groove Circuit (Stems)** au-dessus du Jog, `CUE`/`PLAY` ronds, Pitch à droite, Beat Jump & 8 Pads `2×4`.
  - **🔥 Traktor Kontrol S4** *(Performance)* : layout symétrique en miroir, Stems & Boucles en haut, Transport rectangulaire & 8 Pads RGB `2×4`.
  - **⚡ Pioneer CDJ-3000 + DJM-900NXS2** *(Régie Club Pro)* : 100 % des contrôles club (*Beatgrid Shift*, *Vinyl Brake*, *Split Mono*…).
- **🎹 Contrôleur DJ USB-MIDI natif (Web MIDI API + MIDI Learn 1 clic + Retour LEDs)** :
  - Branchez une vraie platine DJ USB-MIDI (**Pioneer DDJ-200, DDJ-FLX4, DDJ-400, DDJ-1000, Numark Mixtrack 3 / Pro 3 (Serato), Hercules Inpulse…**) dans Chrome, Edge, Brave ou Firefox : détection Plug & Play automatique.
  - Préréglages prêts à l'emploi (**Pioneer DDJ-FLX4 / 400 / 1000**, **Pioneer DDJ-200**, **Numark Mixtrack 3 / Pro 3 (Serato)**) avec décodage **14-bit (MSB+LSB)** sur les Pitch Faders / Volume / Crossfader, gestion des **Jog Wheels** (encodage 64-centered Pioneer & complément à 2 Numark) et **retour LED matériel** (Play, Cue, Sync, PFL, Boucles, Hot Cues).
  - **MIDI Learn 1 clic** et **Moniteur MIDI en direct** dans le panneau **🎹 MIDI** pour mapper n'importe quel contrôleur.
- **📦 Exportateur Multi-Platines (ZIP ou écriture directe sur clé USB)** :
  - **Pioneer CDJ-3000 / XDJ / DDJ** : génère la clé USB complète (`PIONEER/rekordbox/export.pdb` + `PIONEER/USBANLZ/*.DAT/.EXT` + `rekordbox.xml` + `Contents/` en **Original, WAV 16-bit ou AIFF 16-bit 44.1 kHz** compatible CDJ).
  - **Traktor Kontrol S4 / S2** : exporte `collection.nml` v19 (avec `CUE_V2` Hot Cues, Beatgrids & Playlists) + `Tracks/`.
  - **Serato DJ (Numark Mixtrack 3) / Denon Prime (Engine DJ)** : génère le crate binaire natif **`_Serato_/Subcrates/<Nom>.crate`** + `playlist.m3u8` + `Tracks/`.
  - **VirtualDJ / Hercules / Numark** : exporte `virtualdj_database.xml` (`Tags`, `Scan`, `Poi` Cues/Loops) + `Tracks/`.
- **2 Platines indépendantes (A & B)** :
  - **Plateaux Jog Wheel interactifs** : zone centrale vinyle pour le *Scratch* (avant & arrière) et le calage, bordure métallique pour le *Pitch Bend* temporaire, mode `VINYL` / `CDJ`, effet frein vinyle (`BRAKE`) et lecture inversée (`REV` / Censor).
  - **Formes d'onde parallèles 3 bandes (RGB)** synchronisées en temps réel avec grille rythmique (*Beatgrid*), zoom, et vue d'ensemble cliquable (*Needle Drop*).
  - **Détection automatique du BPM**, ajustement `÷2 / ×2`, `TAP BPM`, fader de **Pitch** (`±8%`, `±16%`, `±50%`), boutons `±BEND` et **SYNC** (tempo + phase).
  - **Transport CDJ authentique** : `PLAY/PAUSE`, `CUE` (pose de repère + maintien pour pré-écoute temporaire).
  - **8 Hot Cues** colorés par platine (clic gauche = poser/sauter, clic droit ou `Shift`+clic = effacer) avec **sauvegarde automatique persistante** (Hot Cues, Boucles, BPM & Beatgrid conservés entre vos sessions).
  - **Boucles (Loops)** automatiques synchronisées au BPM (`¼`, `½`, `1`, `2`, `4`, `8` temps) + boucles manuelles `IN / OUT / EXIT / ÷2 / ×2`.
  - **Beat Jump (`−16`, `−4`, `−1`, `+1`, `+4`, `+16` temps)**, **Beatgrid Shift (`◄` `1` `►`)**, **Quantize (`Q`)** et **Slip Mode (`SLIP`)** avec tête de lecture fantôme sur la waveform.
  - **Stems Hybrides (`VOC` / `DRM` / `BAS` / `INS`)** :
    - **Mode DSP temps réel** actif immédiatement dès le lancement (zéro installation ; clic gauche = couper/activer, clic droit = Solo *Acapella / Drums / Bass / Inst*).
    - **Mode Stems IA optionnel (`✨ IA`)** via Demucs (`htdemucs`) en local avec cache disque automatique (`.venv-stems` -> `pip install demucs`).
  - **Mixage harmonique (Roue de Camelot)** : affichage Camelot (`Am · 8A`), surlignage automatique en vert des morceaux compatibles dans le Bac à Disques et filtre **🎯 Harmoniques**.
  - **Auto-Mix (`AUTO`)** (enchaînement automatique avec synchro BPM & fondu) et **Historique de session (`📜 Setlist`)** exportable en `.txt`.
- **Table de mixage 2 voies (style DJM)** :
  - **TRIM (Gain)**, **EQ 3 bandes** (`HIGH`, `MID`, `LOW`) avec boutons **KILL (`K`)** pour des échanges de basses nets.
  - **Filtre Color FX** bipolaire par voie (Passe-Bas à gauche, Passe-Haut à droite).
  - **Faders de volume**, **VU-mètres LED** par voie et **Master stéréo L/R** avec limiteur intégré.
  - **Crossfader** avec courbes sélectionnables (`MIX` puissance constante, `LIN` linéaire, `CUT` scratch) et mode inversé (`REV`).
  - **Pré-écoute Casque (PFL)** par voie avec balance `CUE/MST`, volume casque et mode **SPLIT MONO** (Master à gauche, Pré-écoute à droite pour câble splitter DJ).
  - **Rack Beat FX** assignable (Platine A, Platine B ou Master) : *Echo (Delay synchro BPM)*, *Reverb*, *Flanger*, *Bitcrusher*, *Auto-Filter*.
  - **4 Pads Sampler DJ** : *Airhorn*, *Riser*, *Sub Drop*, *Laser*.
- **🎓 Académie DJ (Apprentissage interactif)** :
  - **9 Tutoriels guidés** (1 par modèle de platine célèbre) avec **surlignage Spotlight** en direct sur chaque bouton de la console.
  - **16 Exercices pratiques progressifs** (*Beatmatching*, *Bass Swap*, *Boucle + Filtre*, *Sortie Echo + Kill*, *Mashup Stems*, *Slip Mode & Beat Jump*, *Mode Aveugle*, *Préparation Harmonique*, *Mix Pop 8A↔8B + Master Tempo*, *Sound Color FX*, *Pitch Play Mélodique*, *Montée Tension Rave*, *Grand Saut Hip-Hop 96 → House 124 BPM*, *Mixage 4 Platines C*, *Vinyl Brake & Cut Drum & Bass 172 BPM*, *Examen Club certifié Mix Coach*) avec **validation en temps réel** et sauvegarde de votre progression.
- **⚙️ 18 Modules Pro Activables / Désactivables en 1 clic (`⚙️ Options`) + Export/Import Profil `.json`** :
  - **Sound Color FX sélectionnables** : transformez le bouton `FILTER` de chaque voie en **Filter, Noise, Dub Echo, Sweep ou Crush** (style Pioneer DJM-900NXS2).
  - **Entrée Micro & Talkover automatique** : parlez en soirée avec atténuation automatique de la musique (−11 dB) dès que votre voix est détectée.
  - **Mode Pitch Play (`🎹 PITCH`)** : transforme les 8 Hot Cues en clavier mélodique (−3 à +7 demi-tons) depuis votre point de repère.
  - **Mode 4 Platines (Mini-Platines C & D dépliables)** : superposez boucles de batterie, samples ou acapellas synchronisés en 1 clic avec *Low Kill*, boucle 4 temps et pré-écoute casque.
  - **Assistant de Transition sur la Waveform (Mix Cue Guide)** : indique en direct le compte à rebours des mesures, le calage et le moment optimal du *Bass Swap*.
  - **Pré-écoute rapide (Preview 14s) + Étoiles (`1–5 ★`) & Tags perso (`Warm-up`, `Banger`, `Chanté`, `Peak`, `Outro`)** directement dans le Bac à Disques (persistants et filtrables dans la recherche).
  - **Export / Import de Profil complet (`.json`)** : sauvegardez et restaurez en 1 clic votre modèle de platine, vos 18 options ON/OFF, raccourcis AZERTY, mapping USB-MIDI, Hot Cues, étoiles, tags et progression Académie.
  - **Master Tempo / Key Lock (`MT`)**, **Double sortie audio (`setSinkId`)**, **Tonalité Camelot + ID3 & Pochettes**, **Sampler 8 Pads personnalisable & Loop Roll**, **Smart Fader (`SMART`)**, **Analyseur de Transitions (`🏆 Note de Mix`) & Jauge Ambiance**, **Auto-Cues & Structure**, **Planificateur de Set (`📈`)**, **Enregistrement `.WAV` + Tracklist**, **Mode Nuit Club / Plein Écran** et **Visualiseur Soirée (`🎆`)**.
- **Mode Entraînement & Enregistrement** :
  - **Indicateur de Phase A/B** pour apprendre à aligner les kicks.
  - **Mode Aveugle (🎧)** qui masque les BPM, la grille rythmique et désactive `SYNC` pour s'entraîner 100% à l'oreille.
  - **Enregistreur de Mix (`REC`)** qui capture le Master et télécharge automatiquement votre session en `.webm`.
- **Bibliothèque intégrée, Clés USB & Compatibilité Rekordbox** :
  - **12 pistes de démonstration multi-styles** synthétisées directement en audio (Deep House 124, Peak Techno 128, Nu-Disco 122, Melodic House 124, Tech House 126, Afro House 118, Hip-Hop 96, Trap 140, Dance Pop 120, UK Garage 132, Hard Trance 138, Drum & Bass 172 BPM) pour pratiquer tous les styles dès le lancement.
  - **Clés USB détectées automatiquement** (bouton **🔌 USB / Rekordbox**) + sélecteur de dossier / chemin manuel.
  - **Compatibilité Rekordbox complète** :
    - **Clés USB CDJ / Device Library** (`PIONEER/rekordbox/export.pdb` + `PIONEER/USBANLZ/*.DAT/.EXT`) : retrouve vos Playlists, BPM, Tonalités, Beatgrids, Hot Cues A–H (avec couleurs), Memory Cues et Boucles.
    - **Clés USB Device Library Plus** (CDJ-3000 / Opus Quad / Rekordbox 7 — `exportLibrary.db` + `USBANLZ`) : lit la base SQLite ou récupère automatiquement tous les morceaux + BPM/Beatgrid/Hot Cues/Boucles via l'index `USBANLZ`.
    - **Import & Export `rekordbox.xml`** : importez votre collection/playlists ou exportez les Hot Cues & Boucles créés dans MixDeck Studio pour les réimporter dans Rekordbox.
  - **Raccourcis clavier complets & personnalisables (AZERTY par défaut)** : chaque bouton des platines A & B et de la table de mixage dispose de son raccourci clavier (configurable en 1 clic via **⌨️ Raccourcis** dans la barre supérieure, avec option d'affichage des badges clavier directement sur les boutons et sauvegarde automatique).
  - **Streaming gratuit Audius (sans compte ni clé API)** : cliquez sur **🎵 Audius** pour parcourir les tendances (*Electronic, House, Techno, Hip-Hop, DnB…*), rechercher des morceaux ou coller un lien `audius.co` — streaming direct en mémoire vive sans téléchargement disque.
  - **Streaming SoundCloud (API Officielle OAuth 2.1)** : cliquez sur **☁️ SC** pour connecter une application SoundCloud (nécessite un compte Artist Pro pour créer des clés API sur `soundcloud.com/you/apps`).
  - **Support AIFF (`.aiff`, `.aif`, `.aifc`)** en plus de `.mp3`, `.wav`, `.ogg`, `.flac`, `.m4a` (conversion serveur + décodeur intégré navigateur).
