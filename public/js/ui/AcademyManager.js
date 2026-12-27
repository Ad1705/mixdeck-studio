/**
 * AcademyManager — Académie DJ interactive intégrée à MixDeck Studio.
 * - 9 Tutoriels guidés étape par étape (1 par modèle de platine célèbre)
 *   avec surlignage visuel (Spotlight) directement sur les boutons de la console !
 * - 16 Exercices pratiques progressifs couvrant tous les modèles & styles (House, Pop, Hip-Hop,
 *   Trap, UK Garage, Hard Trance, Drum & Bass) avec validation temps réel sur le moteur audio.
 */

const PROGRESS_KEY = 'mixdeck_academy_progress_v1';

export const DECK_TUTORIALS = [
  {
    id: 'tut-minimal',
    model: 'minimal',
    badge: '🎛️ Pioneer DDJ-200',
    title: 'Les Fondations du Mix DJ (DDJ-200)',
    duration: '3 min',
    summary: 'Maîtrisez Play/Cue, le tempo (BPM), la lecture des waveforms, l\'EQ 3 bandes et le Crossfader.',
    steps: [
      {
        title: '1. Lancer la musique & le point CUE',
        selector: '#deck-a .transport-row',
        text: 'Le bouton vert PLAY (touche Q) lance ou met en pause la piste. Le bouton orange CUE (touche S) fonctionne comme sur une vraie platine Pioneer CDJ : en pause il pose un repère, en lecture il ramène instantanément au repère, et maintenu enfoncé il pré-écoute temporairement !',
        tip: 'Essayez de maintenir CUE puis d\'appuyer sur PLAY sans relâcher : la lecture continue !',
      },
      {
        title: '2. Aligner les tempos (BPM & Pitch Fader)',
        selector: '#deck-b .pitch-column',
        text: 'Pour enchaîner deux morceaux proprement, ils doivent battre exactement à la même vitesse (même BPM). Montez ou descendez le Pitch Fader pour accélérer/ralentir la platine B jusqu\'au BPM de la platine A (ou utilisez SYNC pour débuter).',
        tip: 'Double-cliquez sur un Pitch Fader pour le remettre instantanément à 0 %.',
      },
      {
        title: '3. Lire les formes d\'onde (Waveforms RGB)',
        selector: '.parallel-wave-section',
        text: 'Les deux pistes défilent l\'une au-dessus de l\'autre avec la tête de lecture au centre. Le ROUGE représente les basses/kicks, le VERT/AMBRE les voix et mélodies, et le CYAN les cymbales. Les traits verticaux rouges marquent le 1er temps de chaque mesure (1-2-3-4).',
        tip: 'Utilisez la vue d\'ensemble sous le titre pour repérer l\'intro, le drop et l\'outro en un coup d\'œil.',
      },
      {
        title: '4. La règle d\'or de l\'EQ 3 bandes',
        selector: '.channel-strip.ch-b',
        text: 'Ne laissez JAMAIS deux lignes de basse (LOW) à fond en même temps, sinon le son sature et devient boueux ! Avant de faire entrer la platine B, tournez son bouton LOW vers la gauche. Puis, sur le 1er temps d\'une phrase, échangez les basses (Bass Swap).',
        tip: 'Glissez verticalement (ou molette) sur un bouton rotatif. Double-clic = retour au centre (0 dB).',
      },
      {
        title: '5. Faders de volume & Crossfader',
        selector: '.crossfader-section',
        text: 'Les faders verticaux (CH A / CH B) contrôlent le volume de chaque platine. Le Crossfader en bas permet de glisser en douceur de la Platine A (gauche) vers la Platine B (droite).',
        tip: 'En club, beaucoup de DJs laissent le Crossfader au centre et mixent uniquement aux faders de voie.',
      },
      {
        title: '6. Le Jog Wheel (Calage & Scratch)',
        selector: '#deck-a .jog-container',
        text: 'Touchez la bordure extérieure métallique du plateau pour faire un Pitch Bend (accélérer/ralentir légèrement afin d\'aligner deux kicks). Touchez le centre vinyle noir pour caler un point ou scratcher !',
        tip: 'L\'indicateur PHASE A/B tout en haut passe au vert "CALÉ ✓" quand vos deux kicks tombent ensemble.',
      },
    ],
  },
  {
    id: 'tut-numark-partymix2',
    model: 'numark_partymix2',
    badge: '🎉 Numark Party Mix MKII',
    title: 'Mix de Soirée & Party Lights (Party Mix MKII)',
    duration: '3 min',
    summary: 'Maîtrisez la rampe 3 LEDs RGB, les plateaux chrome tactiles, l\'EQ 2 bandes + Filtre dédié et les 4 Pads Performance.',
    steps: [
      {
        title: '1. La rampe intégrée 3 LEDs RGB Party Lights',
        selector: '#partymix-lightbar',
        text: 'Signature mythique du Numark Party Mix MKII : ses 3 dômes LED RGB pulsent automatiquement au rythme des basses, médiums et aigus ! Cliquez sur 💡 LIGHTS à droite pour alterner entre BEAT, PARTY, FIXE et OFF.',
        tip: 'Pour encore plus d\'ambiance en soirée, lancez aussi le Visualiseur Soirée plein écran (🎆) sur un 2e écran !',
      },
      {
        title: '2. Le mixage intuitif en EQ 2 bandes (HIGH / LOW) + Filtre',
        selector: '.channel-strip.ch-b',
        text: 'Fidèle au vrai Party Mix MKII, le mixer central va à l\'essentiel : pas de bouton MID superflu, mais un réglage HIGH, un réglage LOW pour les échanges de basses et un grand potentiomètre FILTER dédié sur chaque voie !',
        tip: 'Tournez FILTER à droite pour faire sortir un morceau en douceur dans les aigus, puis double-cliquez pour le couper net.',
      },
      {
        title: '3. Plateaux chrome tactiles & Transport SYNC / CUE / PLAY',
        selector: '#deck-a .jog-container',
        text: 'La bordure noire crantée sert à recaler légèrement le rythme (Pitch Bend), tandis que la surface centrale chrome brossé permet de scratcher ou caler un point Cue.',
        tip: 'Utilisez SYNC pour démarrer vite en soirée, puis amusez-vous avec les 4 pads (Hot Cues), les boucles (1–8 temps) et les 4 FX Pads !',
      },
    ],
  },
  {
    id: 'tut-club',
    model: 'club',
    badge: '🎧 Pioneer DDJ-FLX4 / 400',
    title: 'Transitions de Soirée (DDJ-FLX4 / 400)',
    duration: '4 min',
    summary: 'Utilisez les 4 Hot Cues, l\'Auto-Loop, le Filtre Color FX, les EQ Kill et le Beat FX.',
    steps: [
      {
        title: '1. Préparer vos 4 Hot Cues',
        selector: '#a-hotcues',
        text: 'Les Hot Cues sont des raccourcis instantanés dans le morceau. Exemple classique en soirée : Cue 1 = début du beat (Intro), Cue 2 = début du refrain/Drop, Cue 3 = Break, Cue 4 = Outro (moment où lancer le morceau suivant).',
        tip: 'Clic gauche pose ou saute vers le Cue. Clic droit (ou Shift+clic) efface un Cue. Ils sont sauvegardés automatiquement !',
      },
      {
        title: '2. L\'Auto-Loop pour gagner du temps',
        selector: '#deck-a .loop-section',
        text: 'Si l\'outro d\'un morceau est trop courte pour faire votre transition, cliquez sur 4 ou 8 dans BOUCLE : la platine boucle parfaitement sur 1 ou 2 mesures le temps que vous fassiez entrer la piste B !',
        tip: 'Utilisez ÷2 (4 → 2 → 1 → ½) avant un drop pour créer un roulement de montée en tension (build-up) !',
      },
      {
        title: '3. Le Filtre Color FX (LPF / HPF)',
        selector: '#knob-a-filter',
        text: 'C\'est l\'outil magique des transitions modernes : tourné à gauche = Passe-Bas (son étouffé "sous l\'eau"), tourné à droite = Passe-Haut (coupe les basses et ne garde que les aigus aériens pour sortir un morceau en douceur).',
        tip: 'Double-cliquez sur FILTER pour le couper instantanément au moment du drop !',
      },
      {
        title: '4. L\'échange de basses net avec EQ Kill (K)',
        selector: '.channel-strip.ch-a .kill-btn[data-band="low"]',
        text: 'Au lieu de tourner deux potentiomètres à la fois, cliquez sur le bouton K à côté de LOW pour couper instantanément toutes les basses d\'une platine, puis échangez au début de la mesure suivante.',
        tip: 'En clavier AZERTY : F5 coupe les basses de A, F9 coupe les basses de B.',
      },
      {
        title: '5. Le Rack Beat FX (Echo & Reverb)',
        selector: '.fx-rack',
        text: 'Choisissez ECHO (synchro au BPM !), sélectionnez la cible (A, B ou MST), réglez DEPTH vers midi puis activez ON juste avant de baisser le fader d\'une piste : l\'écho laisse une traînée rythmique très pro au lieu d\'une coupure sèche.',
        tip: 'Touche Espace pour activer/couper le Beat FX au bon moment !',
      },
      {
        title: '6. Mixage harmonique (Roue de Camelot)',
        selector: '#btn-filter-harmonic',
        text: 'Dans le Bac à Disques, les pistes surlignées en vert (✓) ont une tonalité Camelot compatible (même clé ou ±1) avec la platine active. Cliquez sur "🎯 Harmoniques" pour ne voir que les enchaînements garantis sans fausse note !',
        tip: 'Exemple : 8A (Am) se mixe parfaitement avec 8A, 7A (Dm), 9A (Em) ou 8B (C).',
      },
    ],
  },
  {
    id: 'tut-traktor-s4mk3',
    model: 'traktor_s4mk3',
    badge: '🔥 Traktor Kontrol S4 MK3',
    title: 'Haptic Drive, OLED, Mixer FX & Stems (S4 MK3)',
    duration: '4 min',
    summary: 'Exploitez les plateaux Haptic Drive à anneau LED RGB, les écrans OLED, les Mixer FX colorés, les Stems et le Beat Jump.',
    steps: [
      {
        title: '1. Plateaux Haptic Drive™ & Anneau LED RGB',
        selector: '#deck-a .jog-container',
        text: 'Chaque plateau en aluminium brossé du Traktor Kontrol S4 MK3 est entouré d\'un anneau LED RGB : bleu sur A, orange sur B, vert en boucle, et clignotant rouge dans les 20 dernières secondes (alerte fin de piste) !',
        tip: 'L\'écran couleur OLED juste au-dessus du plateau regroupe titre, BPM, tonalité, mesure et waveform d\'ensemble.',
      },
      {
        title: '2. Les Mixer FX colorés (Filter / Noise / Echo / Sweep / Crush)',
        selector: '#colorfx-bar',
        text: 'Signature du mixer central du S4 MK3 : choisissez un effet coloré dans la barre Mixer FX, puis tournez le potentiomètre FILTER de la voie A ou B pour doser l\'effet instantanément !',
        tip: 'Essayez ECHO (orange) ou NOISE (violet) juste avant un drop pour un build-up de club immédiat.',
      },
      {
        title: '3. Les Stems Hybrides (VOC / DRM / BAS / INS)',
        selector: '#a-stems-bar',
        text: 'Séparez chaque morceau en 4 éléments : Voix (VOC), Batterie (DRM), Basse (BAS) et Instruments (INS). Clic gauche = couper un élément. Clic droit = Solo (ex : clic droit sur VOC pour un Acapella instantané !).',
        tip: 'Le mode DSP marche instantanément. Cliquez sur ✨ IA pour une séparation neuronale studio (Demucs).',
      },
      {
        title: '4. Beat Jump (−16 à +16) & Slip Mode',
        selector: '#deck-a .jump-section',
        text: 'Utilisez JUMP (+4, +16, −4) pour naviguer sur la grille sans jamais décaler le rythme, et activez SLIP pour faire des scratchs ou boucles courtes qui retombent pile sur le temps au relâchement.',
        tip: 'Activez "Mode 4 Platines (C & D)" dans Options pour retrouver les 4 voies complètes du S4 MK3 !',
      },
      {
        title: '5. Export Traktor (.nml) & 8 Pads RGB',
        selector: '#a-hotcues',
        text: 'Posez vos 8 Hot Cues RGB (touches 1–4 & F1–F4 pour A ; 7–0 & Pav1–4 pour B), puis cliquez sur 📦 Exporter : le format natif Traktor Pro (collection.nml) est sélectionné automatiquement !',
        tip: 'Branchez votre S4 MK3 en mode MIDI (bouton 🎹 MIDI → profil Traktor S4 MK3).',
      },
    ],
  },
  {
    id: 'tut-serato-mix3',
    model: 'serato_mix3',
    badge: '💿 Serato Mixtrack 3',
    title: 'Numark Mixtrack 3 / Pro 3 & Workflow Serato',
    duration: '4 min',
    summary: 'Maîtrisez les longs Pitch Faders 100mm, les 8 Pads Performance (2×4), le Filtre, les FX et l\'export .crate Serato.',
    steps: [
      {
        title: '1. Les Pitch Faders 100mm en miroir',
        selector: '#deck-a .pitch-column',
        text: 'La signature de la Numark Mixtrack 3 / Pro 3 : de très longs Pitch Faders de 100 mm placés sur les bords extérieurs (à gauche sur A, à droite sur B) pour un calage manuel chirurgical du tempo à ±0.02 %.',
        tip: 'Utilisez les boutons −BEND / +BEND sous le fader (ou la bordure métallique du plateau) pour rattraper un léger décalage.',
      },
      {
        title: '2. Les 8 Performance Pads en grille 2×4',
        selector: '#a-hotcues',
        text: 'Exactement comme sur la Mixtrack Pro 3 sous Serato DJ, vos 8 pads caoutchoutés sont disposés en 2 rangées de 4 sous le plateau : posez vos repères Intro, Drop, Break et Outro pour déclencher vos transitions au doigt.',
        tip: 'En branchant votre vraie Mixtrack 3 en USB (bouton 🎹 MIDI), les 8 pads s\'allument automatiquement !',
      },
      {
        title: '3. Transport Serato (SYNC / CUE / PLAY) & Boucles',
        selector: '#deck-a .transport-row',
        text: 'La barre de transport rectangulaire regroupe SYNC, CUE et PLAY juste sous le plateau, tandis que les boucles automatiques (1–8 temps) et manuelles (IN/OUT) restent accessibles au-dessus du Jog Wheel.',
        tip: 'Activez une boucle 4 temps sur l\'outro pendant que vous préparez la piste B.',
      },
      {
        title: '4. Filtre dédié, Beat FX & Sampler',
        selector: '.fx-rack',
        text: 'Combinez le potentiomètre FILTER par voie avec le rack Beat FX (Echo, Reverb, Flanger) et les 4 pads Sampler pour dynamiser vos transitions exactement comme sur Serato DJ.',
        tip: 'Pensez à exporter vos sets au format binaire natif Serato (.crate + .m3u8) via 📦 Exporter !',
      },
    ],
  },
  {
    id: 'tut-pioneer-rev1',
    model: 'pioneer_rev1',
    badge: '🎚️ Pioneer DDJ-REV1',
    title: 'Layout Battle & Scratch (DDJ-REV1)',
    duration: '3 min',
    summary: 'Découvrez la disposition Battle (Pitch horizontal en haut, grands Jogs Scratch, Crossfader CUT, Stems & 8 Pads).',
    steps: [
      {
        title: '1. Le Pitch Fader horizontal façon platines Battle',
        selector: '#deck-a .pitch-column',
        text: 'Particularité culte de la Pioneer DDJ-REV1 : les Pitch Faders sont placés horizontalement tout en haut des platines, comme deux platines vinyles Technics pivotées à 90° pour le scratch !',
        tip: 'L\'espace autour des Jog Wheels est ainsi 100 % dégagé pour scratcher sans jamais accrocher le pitch.',
      },
      {
        title: '2. Scratch & Cut au Crossfader',
        selector: '.crossfader-section',
        text: 'Cliquez sur CUT dans la barre du Crossfader pour obtenir une coupure ultra franche (style Battle Hip-Hop / Open-Format) puis scratchez sur la zone noire du Jog Wheel.',
        tip: 'Activez VINYL sur la platine et jouez avec les Stems (couper VOC ou DRM) pendant vos drops !',
      },
      {
        title: '3. 8 Pads Performance & CUE/PLAY ronds',
        selector: '#a-hotcues',
        text: 'Les boutons ronds CUE et PLAY restent à gauche du plateau tandis que les 8 pads en 2×4 permettent de lancer vos Hot Cues instantanément.',
        tip: 'Cliquez sur ⚡ Auto-Cue pour poser automatiquement Intro, Drop, Break et Outro.',
      },
    ],
  },
  {
    id: 'tut-hercules-500',
    model: 'hercules_500',
    badge: '🟡 Hercules Inpulse 500',
    title: 'Prise en main Hercules Inpulse 500',
    duration: '3 min',
    summary: 'Best-seller français : calage guidé, Stems, Filtre/FX, 8 Pads RGB et export VirtualDJ / Serato.',
    steps: [
      {
        title: '1. S\'entraîner au calage avec le guide Phase A/B',
        selector: '#phase-assistant',
        text: 'Comme le Beatmatch Guide de l\'Inpulse 500, la barre PHASE A/B en haut vous indique si la Platine B avance ou retarde pour corriger à la main avec la bordure du Jog Wheel.',
        tip: 'Passez ensuite en Mode Aveugle (🎧) quand vous maîtrisez le calage !',
      },
      {
        title: '2. Mixage créatif aux Stems & Filtre',
        selector: '#a-stems-bar',
        text: 'Les 4 boutons VOC / DRM / BAS / INS juste au-dessus du plateau permettent d\'isoler une voix ou de couper la batterie pendant une transition au filtre.',
        tip: 'Clic droit sur VOC = Solo Acapella instantané !',
      },
      {
        title: '3. Brancher votre vraie Inpulse 500 en USB',
        selector: '#btn-midi',
        text: 'Cliquez sur 🎹 MIDI et choisissez le profil intégré "Hercules DJControl Inpulse 500" : faders, EQ, filtres, Jog Wheels et 8 pads sont reconnus directement.',
        tip: 'Vous pouvez aussi personnaliser n\'importe quel bouton en 1 clic grâce au MIDI Learn.',
      },
    ],
  },
  {
    id: 'tut-roland-202',
    model: 'roland_202',
    badge: '🥁 Roland DJ-202',
    title: 'Groove, Sampler TR & Serato (Roland DJ-202)',
    duration: '3 min',
    summary: 'Exploitez le Sampler 8 pads personnalisable (esprit TR-808/909), les Stems et les 8 Hot Cues.',
    steps: [
      {
        title: '1. Le Sampler 8 Pads (esprit boîtes à rythmes Roland)',
        selector: '#sampler-bar',
        text: 'La Roland DJ-202 est célèbre pour ses sons de percussion intégrés. MixDeck Studio met en avant les 8 pads Sampler au centre (HORN, RISER, DROP, LASER, CLAP, SIREN, VOX, BOOM).',
        tip: 'Glissez-déposez (ou clic droit) vos propres fichiers WAV/MP3 sur n\'importe quel pad pour charger vos jingles de soirée !',
      },
      {
        title: '2. Boucles + Stems pour remixer en direct',
        selector: '#deck-a .loop-section',
        text: 'Posez une boucle 4 temps, coupez la batterie (DRM) dans la barre STEMS, puis lancez vos propres claps ou drops au Sampler !',
        tip: 'Activez ROLL pour des roulements rythmiques temporaires en Slip Mode.',
      },
      {
        title: '3. Export .crate Serato & USB-MIDI Roland',
        selector: '#btn-export-hardware',
        text: 'Préparez votre set ici puis cliquez sur 📦 Exporter : le format binaire Serato (.crate) est sélectionné automatiquement pour votre DJ-202.',
        tip: 'Le profil MIDI "Roland DJ-202" est prêt dans 🎹 MIDI.',
      },
    ],
  },
  {
    id: 'tut-pioneer-grv6',
    model: 'pioneer_grv6',
    badge: '🚀 AlphaTheta DDJ-GRV6',
    title: 'Ergonomie Club & Groove Circuit (DDJ-GRV6)',
    duration: '4 min',
    summary: 'Ergonomie CDJ-3000 + Groove Circuit (Stems) directement au-dessus des Jog Wheels.',
    steps: [
      {
        title: '1. Ergonomie CDJ-3000 prête pour le club',
        selector: '#deck-a .transport-row',
        text: 'La DDJ-GRV6 reprend l\'ergonomie exacte d\'une régie club Pioneer : boutons ronds CUE/PLAY en bas à gauche, Pitch Fader toujours à droite sur les 2 platines et Boucles au-dessus du plateau.',
        tip: 'Si vous apprenez sur la DDJ-GRV6, vous serez immédiatement chez vous devant des CDJ-3000 en club !',
      },
      {
        title: '2. Le Groove Circuit (Stems au-dessus du plateau)',
        selector: '#a-stems-bar',
        text: 'Signature de la DDJ-GRV6 : manipulez batterie (DRM), basse (BAS), voix (VOC) et instruments (INS) directement au-dessus du Jog Wheel pour remixer vos morceaux en live.',
        tip: 'Cliquez sur ✨ IA (Demucs) pour passer sur une séparation neuronale qualité studio.',
      },
      {
        title: '3. Beat Jump, Slip Mode & Export Clé USB CDJ',
        selector: '#deck-a .jump-section',
        text: 'Utilisez Beat Jump (−16 à +16 temps) et Slip Mode pour des transitions chirurgicales, puis exportez directement votre clé USB Rekordbox via 📦 Exporter.',
        tip: 'Activez Master Tempo (MT) dans les modes plateau pour garder des voix naturelles en changeant le BPM.',
      },
    ],
  },
  {
    id: 'tut-pro',
    model: 'pro',
    badge: '⚡ Pioneer CDJ-3000 + DJM-900',
    title: 'Maîtrise CDJ-3000 & Export Club',
    duration: '4 min',
    summary: 'Beatgrid Shift, Mode Aveugle à l\'oreille, Split Mono, Rekordbox USB et enregistrement de set.',
    steps: [
      {
        title: '1. Calibrer la Beatgrid (GRID ◄ 1 ►)',
        selector: '#deck-a .grid-shift-group',
        text: 'Si la détection auto place le trait rouge du 1er temps légèrement décalé par rapport au kick, placez la lecture pile sur le premier kick et cliquez sur 1 (ou ajustez par pas de ±10 ms avec ◄ et ►). Le réglage est sauvegardé !',
        tip: 'Une Beatgrid précise rend Quantize (Q), SYNC et les boucles chirurgicalement exacts.',
      },
      {
        title: '2. Vinyl Brake & Reverse (Censor)',
        selector: '#a-brake-btn',
        text: 'Activez BRAKE pour que le bouton PAUSE imite l\'arrêt progressif d\'une platine vinyle Technics. Maintenez REV pour jouer temporairement à l\'envers (effet "Censor" ou transition originale).',
        tip: 'Combinez SLIP + REV pour un vrai effet Censor radio sans perdre le rythme.',
      },
      {
        title: '3. Mode Aveugle : le test ultime à l\'oreille',
        selector: '#btn-blind-mode',
        text: 'Sur certaines vieilles platines ou vinyles, il n\'y a ni SYNC ni grille visuelle. Activez le Mode Aveugle (🎧) : les BPM et la Beatgrid disparaissent ! Utilisez le Pitch Fader et la bordure du Jog Wheel pour caler 100 % à l\'oreille.',
        tip: 'Entraînez-vous 10 min par jour en Mode Aveugle : en 1 semaine votre oreille aura fait un bond géant.',
      },
      {
        title: '4. Pré-écoute Split Mono & Enregistrement REC',
        selector: '#btn-split-mono',
        text: 'Avec un câble splitter DJ (prise jack), activez SPLIT : le Master sort dans l\'oreille gauche et la pré-écoute (CUE A/B) dans l\'oreille droite. Cliquez sur REC en haut pour enregistrer votre set et réécouter vos transitions !',
        tip: 'Ouvrez 📜 Setlist en fin de session pour exporter la liste complète de tous vos morceaux joués.',
      },
      {
        title: '5. Exporter vos musiques pour vraies platines',
        selector: '#btn-export-hardware',
        text: 'Cliquez sur 📦 Exporter pour préparer votre clé USB ou un pack ZIP dans le format exact attendu par votre platine : Pioneer CDJ-3000 (export.pdb + USBANLZ + rekordbox.xml + WAV/AIFF), Traktor S4 (collection.nml), Serato / Denon Prime (.m3u8) ou VirtualDJ (.xml) !',
        tip: 'Vous pouvez aussi brancher une clé USB Rekordbox existante via 🔌 USB / RB pour vous entraîner dessus.',
      },
    ],
  },
];

export const DJ_EXERCISES = [
  // ==================== MINIMALISTE ====================
  {
    id: 'ex-min-beatmatch',
    model: 'minimal',
    difficulty: 'Débutant',
    badge: '🌱 Minimaliste',
    title: 'Exercice 1 — Premier Calage Tempo (Beatmatching)',
    goal: 'Synchronisez la vitesse et les temps de deux morceaux de BPM différents (124 vs 126 BPM).',
    setup: async (app) => {
      app.setDeckModel('minimal', true);
      if (app.blindMode) document.getElementById('btn-blind-mode').click();
      app.engine.deckA.pause();
      app.engine.deckB.pause();
      await app.loadTrackToDeck(app.library.getTrackById('demo-midnight-pulse'), 'A', { silent: true });
      await app.loadTrackToDeck(app.library.getTrackById('demo-bassline-rush'), 'B', { silent: true });
      app.engine.deckA.setPitchPercent(0);
      app.engine.deckB.setPitchPercent(0);
      app._syncPitchUI('A');
      app._syncPitchUI('B');
      document.getElementById('crossfader').value = 0;
      app.engine.setCrossfader(0);
    },
    objectives: [
      {
        id: 'playA',
        label: 'Lancez la Platine A (PLAY ou touche Q)',
        check: (app) => app.engine.deckA.isPlaying,
      },
      {
        id: 'matchBpm',
        label: 'Alignez le BPM de B sur A (±0.3 BPM) via Pitch Fader ou SYNC',
        check: (app) => app.engine.deckA.buffer && app.engine.deckB.buffer
          && Math.abs(app.engine.deckA.getEffectiveBpm() - app.engine.deckB.getEffectiveBpm()) <= 0.3,
      },
      {
        id: 'playPhase',
        label: 'Lancez la Platine B et alignez les kicks (PHASE CALÉE ✓)',
        check: (app) => {
          const dA = app.engine.deckA;
          const dB = app.engine.deckB;
          if (!dA.isPlaying || !dB.isPlaying) return false;
          let diff = dB.getBeatPhase() - dA.getBeatPhase();
          if (diff > 0.5) diff -= 1;
          if (diff < -0.5) diff += 1;
          return Math.abs(diff) < 0.12 && Math.abs(dA.getEffectiveBpm() - dB.getEffectiveBpm()) <= 0.4;
        },
      },
    ],
  },
  {
    id: 'ex-min-bassswap',
    model: 'minimal',
    difficulty: 'Débutant',
    badge: '🌱 Minimaliste',
    title: 'Exercice 2 — Transition EQ & Bass Swap',
    goal: 'Passez proprement de la Platine A à la Platine B sans jamais superposer deux basses.',
    setup: async (app) => {
      app.setDeckModel('minimal', true);
      if (app.blindMode) document.getElementById('btn-blind-mode').click();
      app.engine.deckA.pause();
      app.engine.deckB.pause();
      await app.loadTrackToDeck(app.library.getTrackById('demo-midnight-pulse'), 'A', { silent: true });
      await app.loadTrackToDeck(app.library.getTrackById('demo-velvet-horizon'), 'B', { silent: true });
      app.knobs['a-low'].setValue(0, true);
      app.knobs['b-low'].setValue(0, true);
      document.getElementById('crossfader').value = -1;
      app.engine.setCrossfader(-1);
      app.engine.deckA.play();
    },
    objectives: [
      {
        id: 'cutLowB',
        label: 'Coupez les basses (LOW) de la Platine B avant son entrée',
        check: (app) => app.engine.deckB.eqValues.low <= -0.65 || app.engine.deckB.eqKills.low,
      },
      {
        id: 'bringInB',
        label: 'Lancez B et amenez le Crossfader vers le centre (−0.4 à +0.4)',
        check: (app) => app.engine.deckB.isPlaying && Math.abs(app.engine.crossfader) <= 0.4,
      },
      {
        id: 'bassSwap',
        label: 'Échangez les basses : coupez LOW de A et remontez LOW de B au centre',
        check: (app) => (app.engine.deckA.eqValues.low <= -0.55 || app.engine.deckA.eqKills.low)
          && app.engine.deckB.eqValues.low >= -0.25 && !app.engine.deckB.eqKills.low,
      },
      {
        id: 'finishB',
        label: 'Terminez la transition sur B (Crossfader tout à droite > +0.85)',
        check: (app) => app.engine.deckB.isPlaying && app.engine.crossfader >= 0.85,
      },
    ],
  },

  // ==================== CLUB ====================
  {
    id: 'ex-club-loop-filter',
    model: 'club',
    difficulty: 'Intermédiaire',
    badge: '🎧 Club',
    title: 'Exercice 3 — Boucle 4 temps & Filtre Passe-Haut',
    goal: 'Préparez une sortie club fluide en posant un Hot Cue, une Auto-Loop 4 temps et un balayage Filtre.',
    setup: async (app) => {
      app.setDeckModel('club', true);
      app.engine.deckA.pause();
      app.engine.deckB.pause();
      app.knobs['a-filter'].setValue(0, true);
      await app.loadTrackToDeck(app.library.getTrackById('demo-solar-groove'), 'A', { silent: true });
      app.engine.deckA.clearHotCue(0);
      app._updateHotCuePadsUI('A', { skipSave: true });
      document.getElementById('crossfader').value = 0;
      app.engine.setCrossfader(0);
    },
    objectives: [
      {
        id: 'setHc1',
        label: 'Lancez la Platine A et posez un Hot Cue 1 (clic sur pad 1 ou touche 1)',
        check: (app) => app.engine.deckA.isPlaying && Boolean(app.engine.deckA.hotCues[0]),
      },
      {
        id: 'loop4',
        label: 'Activez une Auto-Loop de 4 temps sur la Platine A (bouton 4 ou touche A)',
        check: (app) => app.engine.deckA.loopActive && Math.abs(app.engine.deckA.loopBeats - 4) < 0.01,
      },
      {
        id: 'hpfSweep',
        label: 'Tournez le bouton FILTER de A vers la droite (Passe-Haut > +0.35)',
        check: (app) => app.engine.deckA.filterValue >= 0.35,
      },
      {
        id: 'exitLoop',
        label: 'Quittez la boucle (EXIT) et ramenez FILTER au centre (double-clic)',
        check: (app) => !app.engine.deckA.loopActive && Math.abs(app.engine.deckA.filterValue) <= 0.12,
      },
    ],
  },
  {
    id: 'ex-club-echo-out',
    model: 'club',
    difficulty: 'Intermédiaire',
    badge: '🎧 Club',
    title: 'Exercice 4 — Sortie Echo + EQ Kill',
    goal: 'Utilisez le Beat FX Echo et le bouton Kill (K) pour une transition énergique de soirée.',
    setup: async (app) => {
      app.setDeckModel('club', true);
      app.engine.setFxParams({ type: 'echo', target: 'A', enabled: false, level: 0.55 });
      document.getElementById('fx-type').value = 'echo';
      document.getElementById('btn-fx-on').classList.remove('active');
      document.querySelectorAll('.fx-target-btn').forEach((b) => b.classList.toggle('active', b.dataset.target === 'A'));
      await app.loadTrackToDeck(app.library.getTrackById('demo-midnight-pulse'), 'A', { silent: true });
      await app.loadTrackToDeck(app.library.getTrackById('demo-neon-warehouse'), 'B', { silent: true });
      document.getElementById('crossfader').value = 0;
      app.engine.setCrossfader(0);
    },
    objectives: [
      {
        id: 'playSync',
        label: 'Lancez A, synchronisez B (SYNC) et lancez B',
        check: (app) => app.engine.deckA.isPlaying && app.engine.deckB.isPlaying
          && Math.abs(app.engine.deckA.getEffectiveBpm() - app.engine.deckB.getEffectiveBpm()) <= 0.35,
      },
      {
        id: 'killLowA',
        label: 'Coupez les basses de A d\'un clic sur son bouton Kill (K) LOW',
        check: (app) => app.engine.deckA.eqKills.low,
      },
      {
        id: 'fxOn',
        label: 'Activez le Beat FX ECHO (bouton ON ou touche Espace)',
        check: (app) => app.engine.fxState.enabled,
      },
      {
        id: 'fadeOutA',
        label: 'Descendez le fader de volume A (< 0.15) pour laisser l\'écho résonner',
        check: (app) => app.engine.deckA.channelFader <= 0.15 && app.engine.deckB.isPlaying,
      },
    ],
  },

  // ==================== NUMARK PARTY MIX MKII ====================
  {
    id: 'ex-partymix-filter',
    model: 'numark_partymix2',
    difficulty: 'Débutant',
    badge: '🎉 Party Mix MKII',
    title: 'Exercice 4b — Transition Soirée au Filtre (Party Mix MKII)',
    goal: 'Enchaînez deux hits avec l\'EQ 2 bandes (LOW), le Filtre dédié et une boucle 4 temps sous les Party Lights !',
    setup: async (app) => {
      app.setDeckModel('numark_partymix2', true);
      await app.loadTrackToDeck(app.library.getTrackById('demo-starlight-pop'), 'A', { silent: true });
      await app.loadTrackToDeck(app.library.getTrackById('demo-solar-groove'), 'B', { silent: true });
      app.engine.deckB.syncTo(app.engine.deckA, false);
      app._syncPitchUI('B');
      document.getElementById('crossfader').value = -1;
      app.engine.setCrossfader(-1);
    },
    objectives: [
      {
        id: 'playBoth',
        label: 'Lancez les Platines A et B synchronisées (les 3 LEDs Party Lights s\'animent !)',
        check: (app) => app.engine.deckA.isPlaying && app.engine.deckB.isPlaying,
      },
      {
        id: 'cutLowB',
        label: 'Baissez les basses (LOW) de la Platine B (< −8 dB) avant d\'ouvrir le Crossfader',
        check: (app) => app.engine.deckB.eqValues.low <= -8,
      },
      {
        id: 'sweepFilterA',
        label: 'Amenez le Crossfader vers le centre et filtrez la sortie de A avec FILTER (> +0.25 ou < −0.25)',
        check: (app) => Math.abs(app.engine.crossfader) <= 0.45 && Math.abs(app.engine.deckA.filterValue) >= 0.25,
      },
      {
        id: 'finishOnB',
        label: 'Remettez LOW B à 0 dB et glissez le Crossfader vers B (> +0.75)',
        check: (app) => app.engine.deckB.eqValues.low >= -2 && app.engine.crossfader >= 0.75,
      },
    ],
  },

  // ==================== TRAKTOR KONTROL S4 MK3 ====================
  {
    id: 'ex-perf-stems',
    model: 'traktor_s4mk3',
    difficulty: 'Avancé',
    badge: '🔥 Traktor S4 MK3',
    title: 'Exercice 5 — Mashup Live aux Stems',
    goal: 'Isolez et recombinez les Stems (VOC / DRM / BAS / INS) entre deux platines synchronisées.',
    setup: async (app) => {
      app.setDeckModel('traktor_s4mk3', true);
      await app.loadTrackToDeck(app.library.getTrackById('demo-midnight-pulse'), 'A', { silent: true });
      await app.loadTrackToDeck(app.library.getTrackById('demo-bassline-rush'), 'B', { silent: true });
      app.engine.deckB.syncTo(app.engine.deckA, false);
      app._syncPitchUI('B');
      document.getElementById('crossfader').value = 0;
      app.engine.setCrossfader(0);
    },
    objectives: [
      {
        id: 'bothPlay',
        label: 'Lancez les Platines A et B en même temps',
        check: (app) => app.engine.deckA.isPlaying && app.engine.deckB.isPlaying,
      },
      {
        id: 'muteStemA',
        label: 'Coupez au moins un Stem sur la Platine A (ex : BAS ou VOC)',
        check: (app) => Object.values(app.engine.deckA.stemEnabled).some((v) => !v),
      },
      {
        id: 'soloStemB',
        label: 'Faites un Solo Stem sur la Platine B (clic droit sur VOC, DRM, BAS ou INS)',
        check: (app) => Object.values(app.engine.deckB.stemEnabled).filter(Boolean).length === 1,
      },
      {
        id: 'restoreAll',
        label: 'Réactivez les 4 Stems sur B pour le retour complet (reclic droit sur le stem actif)',
        check: (app) => Object.values(app.engine.deckB.stemEnabled).every(Boolean),
      },
    ],
  },
  {
    id: 'ex-perf-slip-jump',
    model: 'traktor_s4mk3',
    difficulty: 'Avancé',
    badge: '🔥 Traktor S4 MK3',
    title: 'Exercice 6 — Build-Up Slip Mode & Beat Jump',
    goal: 'Manipulez la structure du morceau avec Beat Jump et Slip Mode sans jamais perdre le rythme.',
    setup: async (app) => {
      app.setDeckModel('traktor_s4mk3', true);
      app.engine.deckA.setSlipMode(false);
      document.getElementById('a-slip-btn').classList.remove('active');
      await app.loadTrackToDeck(app.library.getTrackById('demo-neon-warehouse'), 'A', { silent: true });
      app.engine.deckA.seek(0);
    },
    objectives: [
      {
        id: 'enableSlip',
        label: 'Lancez la Platine A et activez le Slip Mode (bouton SLIP)',
        check: (app) => app.engine.deckA.isPlaying && app.engine.deckA.slipMode,
      },
      {
        id: 'beatJump',
        label: 'Faites un Beat Jump en avant (+4 ou +16 temps) pour sauter l\'intro',
        check: (app) => app.engine.deckA.getCurrentTime() >= 6.0,
      },
      {
        id: 'shortLoop',
        label: 'Enclenchez une boucle courte (1 ou ½ temps) — observez la ligne jaune fantôme',
        check: (app) => app.engine.deckA.loopActive && app.engine.deckA.loopBeats <= 1,
      },
      {
        id: 'slipReturn',
        label: 'Quittez la boucle (EXIT) : la platine rattrape automatiquement la tête fantôme !',
        check: (app) => !app.engine.deckA.loopActive && app.engine.deckA.isPlaying,
      },
    ],
  },

  // ==================== PRO STUDIO ====================
  {
    id: 'ex-pro-blind',
    model: 'pro',
    difficulty: 'Expert',
    badge: '⚡ Pro Studio',
    title: 'Exercice 7 — Défi Calage à l\'Oreille (Mode Aveugle)',
    goal: 'Calez deux platines 100 % à l\'oreille sans BPM, sans Beatgrid et sans SYNC !',
    setup: async (app) => {
      app.setDeckModel('pro', true);
      if (!app.blindMode) document.getElementById('btn-blind-mode').click();
      await app.loadTrackToDeck(app.library.getTrackById('demo-midnight-pulse'), 'A', { silent: true });
      await app.loadTrackToDeck(app.library.getTrackById('demo-velvet-horizon'), 'B', { silent: true });
      // Deliberately offset Deck B pitch by +2.8% so student must match tempo by ear!
      app.engine.deckA.setPitchPercent(0);
      app.engine.deckB.setPitchPercent(2.8);
      app._syncPitchUI('A');
      app._syncPitchUI('B');
      document.getElementById('crossfader').value = 0;
      app.engine.setCrossfader(0);
    },
    objectives: [
      {
        id: 'playBoth',
        label: 'Lancez la Platine A et la Platine B (Mode Aveugle actif)',
        check: (app) => app.blindMode && app.engine.deckA.isPlaying && app.engine.deckB.isPlaying,
      },
      {
        id: 'earTempo',
        label: 'Écoutez la dérive et ajustez le Pitch Fader de B jusqu\'à ±0.4 BPM de A',
        check: (app) => Math.abs(app.engine.deckA.getEffectiveBpm() - app.engine.deckB.getEffectiveBpm()) <= 0.4,
      },
      {
        id: 'earPhase',
        label: 'Utilisez la bordure du Jog Wheel ou ±BEND pour caler les kicks ensemble !',
        check: (app) => {
          const dA = app.engine.deckA;
          const dB = app.engine.deckB;
          if (!dA.isPlaying || !dB.isPlaying) return false;
          let diff = dB.getBeatPhase() - dA.getBeatPhase();
          if (diff > 0.5) diff -= 1;
          if (diff < -0.5) diff += 1;
          return Math.abs(diff) < 0.14 && Math.abs(dA.getEffectiveBpm() - dB.getEffectiveBpm()) <= 0.45;
        },
      },
    ],
  },
  {
    id: 'ex-pro-prep',
    model: 'pro',
    difficulty: 'Expert',
    badge: '⚡ Pro Studio',
    title: 'Exercice 8 — Préparation de Set Harmonique',
    goal: 'Préparez une piste comme un pro : Hot Cues, ajustement Beatgrid et choix d\'une piste harmonique Camelot.',
    setup: async (app) => {
      app.setDeckModel('pro', true);
      if (app.blindMode) document.getElementById('btn-blind-mode').click();
      await app.loadTrackToDeck(app.library.getTrackById('demo-midnight-pulse'), 'A', { silent: true });
      app.engine.deckA.clearHotCue(0);
      app.engine.deckA.clearHotCue(1);
      app._updateHotCuePadsUI('A', { skipSave: true });
      app._academyGridShifted = false;
    },
    objectives: [
      {
        id: 'twoCues',
        label: 'Posez au moins 2 Hot Cues sur la Platine A',
        check: (app) => app.engine.deckA.hotCues.filter(Boolean).length >= 2,
      },
      {
        id: 'shiftGrid',
        label: 'Testez le réglage Beatgrid sur A (cliquez ◄, 1 ou ► dans GRID)',
        check: (app) => Boolean(app._academyGridShifted),
      },
      {
        id: 'loadHarmonic',
        label: 'Chargez sur B une piste harmoniquement compatible Camelot avec A (ex : Solar Groove 7A, Afro Sunset 9A ou Starlight Pop 8B)',
        check: (app) => {
          const idB = app.engine.deckB.trackMeta?.id;
          return ['demo-solar-groove', 'demo-afro-sunset', 'demo-starlight-pop', 'demo-urban-bounce', 'demo-hyper-trance', 'demo-trap-ignite'].includes(idB);
        },
      },
    ],
  },

  // ==================== 8 NOUVEAUX EXERCICES (9 À 16) ====================
  {
    id: 'ex-min-pop-keylock',
    model: 'minimal',
    difficulty: 'Débutant',
    badge: '🎛️ DDJ-200 / Pop',
    title: 'Exercice 9 — Mix Pop & Harmonie Majeur/Mineur (8A ↔ 8B)',
    goal: 'Enchaînez Deep House (Am · 8A) vers Dance Pop (C · 8B) en gardant les mélodies naturelles grâce au Master Tempo (MT).',
    setup: async (app) => {
      app.setDeckModel('club', true);
      if (app.blindMode) document.getElementById('btn-blind-mode').click();
      app.features?.setEnabled('keyLock', true, true);
      app.engine.deckA.pause();
      app.engine.deckB.pause();
      await app.loadTrackToDeck(app.library.getTrackById('demo-midnight-pulse'), 'A', { silent: true });
      await app.loadTrackToDeck(app.library.getTrackById('demo-starlight-pop'), 'B', { silent: true });
      app.engine.deckB.setKeyLock(false);
      document.getElementById('b-keylock-btn')?.classList.remove('active');
      app.engine.deckB.setPitchPercent(0);
      app._syncPitchUI('B');
      document.getElementById('crossfader').value = -1;
      app.engine.setCrossfader(-1);
      app.engine.deckA.play();
    },
    objectives: [
      {
        id: 'enableMtB',
        label: 'Activez Master Tempo (bouton MT) sur la Platine B pour verrouiller sa tonalité',
        check: (app) => app.engine.deckB.keyLock,
      },
      {
        id: 'syncPop',
        label: 'Accélérez B de 120 vers 124 BPM (±0.4 BPM) via Pitch Fader ou SYNC',
        check: (app) => Math.abs(app.engine.deckA.getEffectiveBpm() - app.engine.deckB.getEffectiveBpm()) <= 0.4,
      },
      {
        id: 'mixToPop',
        label: 'Lancez B, coupez les basses de A et passez le Crossfader sur B (> +0.75)',
        check: (app) => app.engine.deckB.isPlaying && app.engine.crossfader >= 0.75
          && (app.engine.deckA.eqValues.low <= -0.45 || app.engine.deckA.eqKills.low || !app.engine.deckA.isPlaying),
      },
    ],
  },
  {
    id: 'ex-herc-colorfx',
    model: 'hercules_500',
    difficulty: 'Intermédiaire',
    badge: '🟡 Inpulse 500',
    title: 'Exercice 10 — Sound Color FX : Dub Echo & Noise Sweep',
    goal: 'Utilisez le sélecteur COLOR FX du mixer pour transformer le bouton FILTER en Dub Echo puis Noise/Crush.',
    setup: async (app) => {
      app.setDeckModel('hercules_500', true);
      app.features?.setEnabled('colorFxModes', true, true);
      app.setColorFxMode?.('filter', true);
      app.knobs['a-filter']?.setValue(0, true);
      await app.loadTrackToDeck(app.library.getTrackById('demo-starlight-pop'), 'A', { silent: true });
      await app.loadTrackToDeck(app.library.getTrackById('demo-uk-garage'), 'B', { silent: true });
      document.getElementById('crossfader').value = 0;
      app.engine.setCrossfader(0);
    },
    objectives: [
      {
        id: 'selectEchoCfx',
        label: 'Cliquez sur ECHO dans la barre COLOR FX du mixer',
        check: (app) => app.engine.deckA.colorFxMode === 'echo',
      },
      {
        id: 'turnEchoKnob',
        label: 'Lancez la Platine A et tournez son potentiomètre ECHO (> +0.35 ou < −0.35)',
        check: (app) => app.engine.deckA.isPlaying && Math.abs(app.engine.deckA.filterValue) >= 0.35,
      },
      {
        id: 'switchNoiseOrCrush',
        label: 'Passez le sélecteur COLOR FX sur NOISE, SWEEP ou CRUSH',
        check: (app) => ['noise', 'sweep', 'crush'].includes(app.engine.deckA.colorFxMode),
      },
      {
        id: 'releaseDrop',
        label: 'Ramenez le bouton Color FX de A au centre (double-clic) pour relâcher le son net !',
        check: (app) => app.engine.deckA.isPlaying && Math.abs(app.engine.deckA.filterValue) <= 0.1,
      },
    ],
  },
  {
    id: 'ex-mix3-pitchplay',
    model: 'serato_mix3',
    difficulty: 'Intermédiaire',
    badge: '💿 Mixtrack 3',
    title: 'Exercice 11 — Pitch Play Créatif (Pads Mélodiques)',
    goal: 'Transformez les 8 Pads en clavier musical (🎹 PITCH) pour rejouer un repère à différentes hauteurs.',
    setup: async (app) => {
      app.setDeckModel('serato_mix3', true);
      app.features?.setEnabled('pitchPlay', true, true);
      app.setPitchPlayMode?.('A', false);
      await app.loadTrackToDeck(app.library.getTrackById('demo-urban-bounce'), 'A', { silent: true });
      app.engine.deckA.pause();
      app.engine.deckA.seek(0);
    },
    objectives: [
      {
        id: 'setAnchorCue',
        label: 'Posez un Hot Cue 1 sur A (ou cliquez ⚡ Auto-Cue) comme point d\'ancrage',
        check: (app) => app.engine.deckA.hotCues.some(Boolean),
      },
      {
        id: 'enablePitchPlay',
        label: 'Activez le mode 🎹 PITCH dans l\'en-tête des Hot Cues de A',
        check: (app) => app.engine.deckA.pitchPlayMode,
      },
      {
        id: 'playPitchedPad',
        label: 'Jouez une note transposée sur les pads (ex : +2st, +4st ou −2st)',
        check: (app) => app.engine.deckA.pitchPlayMode && app.engine.deckA.isPlaying && app.engine.deckA.pitchPlaySemitones !== 0,
      },
      {
        id: 'exitPitchPlay',
        label: 'Désactivez 🎹 PITCH pour revenir aux Hot Cues classiques',
        check: (app) => !app.engine.deckA.pitchPlayMode,
      },
    ],
  },
  {
    id: 'ex-roland-buildup',
    model: 'roland_202',
    difficulty: 'Intermédiaire',
    badge: '🥁 Roland DJ-202',
    title: 'Exercice 12 — Montée Tension Rave (Loop ÷2 + Filtre + Sampler)',
    goal: 'Créez un vrai build-up de festival sur Hard Trance (138 BPM) en rétrécissant une boucle avant de lâcher le drop.',
    setup: async (app) => {
      app.setDeckModel('roland_202', true);
      app.knobs['a-filter']?.setValue(0, true);
      app.setColorFxMode?.('filter', true);
      await app.loadTrackToDeck(app.library.getTrackById('demo-hyper-trance'), 'A', { silent: true });
      document.getElementById('crossfader').value = 0;
      app.engine.setCrossfader(0);
    },
    objectives: [
      {
        id: 'startLoop4',
        label: 'Lancez Hyper Trance (A) et enclenchez une boucle 4 temps (bouton 4)',
        check: (app) => app.engine.deckA.isPlaying && app.engine.deckA.loopActive && app.engine.deckA.loopBeats >= 2,
      },
      {
        id: 'tightenLoop',
        label: 'Accélérez le roulement jusqu\'à 1 temps ou moins (cliquez ÷2 ou ¼ / ½)',
        check: (app) => app.engine.deckA.loopActive && app.engine.deckA.loopBeats <= 1,
      },
      {
        id: 'filterBuild',
        label: 'Montez le filtre Passe-Haut de A (> +0.30) pour créer la tension',
        check: (app) => app.engine.deckA.filterValue >= 0.3,
      },
      {
        id: 'dropRelease',
        label: 'Lâchez le Drop : quittez la boucle (EXIT) et remettez FILTER au centre !',
        check: (app) => app.engine.deckA.isPlaying && !app.engine.deckA.loopActive && Math.abs(app.engine.deckA.filterValue) <= 0.12,
      },
    ],
  },
  {
    id: 'ex-rev1-tempojump',
    model: 'pioneer_rev1',
    difficulty: 'Avancé',
    badge: '🎚️ DDJ-REV1 Battle',
    title: 'Exercice 13 — Grand Saut de Tempo (Hip-Hop 96 → House 124 BPM)',
    goal: 'Passez d\'un groove Hip-Hop (96 BPM) à de la Deep House (124 BPM) grâce à la technique pro Loop + Echo Out.',
    setup: async (app) => {
      app.setDeckModel('pioneer_rev1', true);
      app.engine.setFxParams({ type: 'echo', target: 'A', enabled: false, level: 0.6 });
      document.getElementById('fx-type').value = 'echo';
      document.getElementById('btn-fx-on').classList.remove('active');
      document.querySelectorAll('.fx-target-btn').forEach((b) => b.classList.toggle('active', b.dataset.target === 'A'));
      await app.loadTrackToDeck(app.library.getTrackById('demo-urban-bounce'), 'A', { silent: true });
      await app.loadTrackToDeck(app.library.getTrackById('demo-midnight-pulse'), 'B', { silent: true });
      app.engine.deckA.setChannelFader(0.85);
      document.getElementById('a-fader').value = '0.85';
      document.getElementById('crossfader').value = 0;
      app.engine.setCrossfader(0);
    },
    objectives: [
      {
        id: 'loopHipHop',
        label: 'Lancez Urban Bounce (A, 96 BPM) et posez une boucle 2 ou 4 temps',
        check: (app) => app.engine.deckA.isPlaying && app.engine.deckA.loopActive,
      },
      {
        id: 'echoOnA',
        label: 'Activez le Beat FX ECHO (ON / Espace) sur A pour préparer l\'écho de sortie',
        check: (app) => app.engine.fxState.enabled && app.engine.fxState.type === 'echo',
      },
      {
        id: 'slamHouseB',
        label: 'Coupez A (pause ou fader < 0.15) et lancez Midnight Pulse (B, 124 BPM) sur le temps !',
        check: (app) => app.engine.deckB.isPlaying && (!app.engine.deckA.isPlaying || app.engine.deckA.channelFader <= 0.15),
      },
    ],
  },
  {
    id: 'ex-grv6-fourdecks',
    model: 'pioneer_grv6',
    difficulty: 'Avancé',
    badge: '🚀 DDJ-GRV6 · 4 Decks',
    title: 'Exercice 14 — Mixage 4 Platines : Boucle sur Mini-Platine C',
    goal: 'Superposez une boucle UK Garage synchronisée sur la Mini-Platine C par-dessus votre mix Tech House sans saturer les graves.',
    setup: async (app) => {
      app.setDeckModel('pioneer_grv6', true);
      app.features?.setEnabled('fourDecks', true, true);
      app.engine.deckA.pause();
      app.engine.deckC.pause();
      await app.loadTrackToDeck(app.library.getTrackById('demo-bassline-rush'), 'A', { silent: true });
      await app.loadTrackToDeck(app.library.getTrackById('demo-uk-garage'), 'C', { silent: true });
      app.engine.deckC.setEqKill('low', false);
      document.getElementById('c-lowkill')?.classList.remove('active');
    },
    objectives: [
      {
        id: 'playDeckA',
        label: 'Lancez la Platine A (Bassline Rush, 126 BPM)',
        check: (app) => app.engine.deckA.isPlaying,
      },
      {
        id: 'syncPlayC',
        label: 'Synchronisez (SYNC) et lancez la Mini-Platine C (2-Step Midnight)',
        check: (app) => app.engine.deckC.isPlaying
          && Math.abs(app.engine.deckA.getEffectiveBpm() - app.engine.deckC.getEffectiveBpm()) <= 0.5,
      },
      {
        id: 'loopC4',
        label: 'Enclenchez la boucle 4 temps (4B) sur la Mini-Platine C',
        check: (app) => app.engine.deckC.loopActive,
      },
      {
        id: 'lowKillC',
        label: 'Activez LOW K sur la Mini-Platine C pour garder uniquement sa rythmique & ses accords !',
        check: (app) => app.engine.deckC.eqKills.low && app.engine.deckC.isPlaying && app.engine.deckA.isPlaying,
      },
    ],
  },
  {
    id: 'ex-pro-dnb-brake',
    model: 'pro',
    difficulty: 'Expert',
    badge: '⚡ CDJ-3000 · DnB',
    title: 'Exercice 15 — Vinyl Brake & Cut vers Drum & Bass (172 BPM)',
    goal: 'Réalisez une bascule spectaculaire vers le Drum & Bass (172 BPM) en combinant arrêt vinyle BRAKE et Crossfader CUT.',
    setup: async (app) => {
      app.setDeckModel('pro', true);
      if (app.blindMode) document.getElementById('btn-blind-mode').click();
      app.engine.deckA.vinylBrake = false;
      document.getElementById('a-brake-btn')?.classList.remove('active');
      await app.loadTrackToDeck(app.library.getTrackById('demo-velvet-horizon'), 'A', { silent: true });
      await app.loadTrackToDeck(app.library.getTrackById('demo-liquid-rush'), 'B', { silent: true });
      document.getElementById('crossfader').value = -1;
      app.engine.setCrossfader(-1);
    },
    objectives: [
      {
        id: 'setCutBrake',
        label: 'Passez la courbe Crossfader sur CUT et activez BRAKE sur la Platine A',
        check: (app) => app.engine.crossfaderCurve === 'scratch' && app.engine.deckA.vinylBrake,
      },
      {
        id: 'playVelvet',
        label: 'Lancez Velvet Horizon sur la Platine A',
        check: (app) => app.engine.deckA.isPlaying,
      },
      {
        id: 'brakeAndSlamDnb',
        label: 'Mettez A en pause (effet frein vinyle !), basculez le Crossfader à droite (> +0.85) et lancez Liquid Rush (172 BPM) !',
        check: (app) => !app.engine.deckA.isPlaying && app.engine.deckB.isPlaying && app.engine.crossfader >= 0.85,
      },
    ],
  },
  {
    id: 'ex-pro-coach-exam',
    model: 'pro',
    difficulty: 'Expert',
    badge: '🏆 Examen Club',
    title: 'Exercice 16 — Examen Club : Transition Validée par le Mix Coach',
    goal: 'Prouvez votre niveau soirée : Auto-Cues, calage harmonique Afro → Deep House (9A → 8A) et transition propre certifiée !',
    setup: async (app) => {
      app.setDeckModel('pro', true);
      if (app.blindMode) document.getElementById('btn-blind-mode').click();
      app.features?.setEnabled('mixCoach', true, true);
      app.features?.setEnabled('autoCues', true, true);
      app.mixCoach?.reset();
      await app.loadTrackToDeck(app.library.getTrackById('demo-afro-sunset'), 'A', { silent: true });
      await app.loadTrackToDeck(app.library.getTrackById('demo-midnight-pulse'), 'B', { silent: true });
      app.engine.deckA.hotCues.fill(null);
      app.engine.deckB.hotCues.fill(null);
      app._updateHotCuePadsUI('A', { skipSave: true });
      app._updateHotCuePadsUI('B', { skipSave: true });
      document.getElementById('crossfader').value = 0;
      app.engine.setCrossfader(0);
    },
    objectives: [
      {
        id: 'autoCuesBoth',
        label: 'Générez les Auto-Cues (⚡ Auto-Cue) sur la Platine A et sur la Platine B',
        check: (app) => app.engine.deckA.hotCues.filter(Boolean).length >= 3
          && app.engine.deckB.hotCues.filter(Boolean).length >= 3,
      },
      {
        id: 'cleanCoachTransition',
        label: 'Lancez A & B calées (±0.5 BPM), coupez une basse (LOW) et tenez 3s pour valider une Transition Propre Harmonique !',
        check: (app) => Boolean(app.mixCoach && app.mixCoach.stats.cleanTransitions >= 1),
      },
    ],
  },
];

export class AcademyManager {
  constructor(app) {
    this.app = app;
    this.completedExercises = new Set();
    this.completedTutorials = new Set();
    this.activeTab = 'tutorials'; // tutorials | exercises
    this.modelFilter = 'all';

    // Active guided session (either tutorial or exercise)
    this.activeSession = null; // { kind: 'tutorial'|'exercise', data, stepIdx, completedStepIds: Set }
    this._highlightedEl = null;
    this._checkTimer = null;

    this._loadProgress();
    this._bindUI();
  }

  _loadProgress() {
    try {
      const raw = JSON.parse(localStorage.getItem(PROGRESS_KEY) || '{}');
      if (Array.isArray(raw.exercises)) raw.exercises.forEach((id) => this.completedExercises.add(id));
      if (Array.isArray(raw.tutorials)) raw.tutorials.forEach((id) => this.completedTutorials.add(id));
    } catch (_) {}
  }

  _saveProgress() {
    try {
      localStorage.setItem(PROGRESS_KEY, JSON.stringify({
        exercises: Array.from(this.completedExercises),
        tutorials: Array.from(this.completedTutorials),
      }));
    } catch (_) {}
  }

  _bindUI() {
    this.modal = document.getElementById('academy-modal');
    this.listEl = document.getElementById('academy-content');
    this.progressEl = document.getElementById('academy-progress-summary');
    this.hudEl = document.getElementById('coach-hud');

    document.getElementById('btn-academy').addEventListener('click', () => {
      this.renderCatalog();
      this.modal.classList.remove('hidden');
    });
    document.getElementById('btn-close-academy').addEventListener('click', () => {
      this.modal.classList.add('hidden');
    });
    this.modal.addEventListener('click', (e) => {
      if (e.target === this.modal) this.modal.classList.add('hidden');
    });

    this.modal.querySelectorAll('.academy-tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.modal.querySelectorAll('.academy-tab-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.activeTab = btn.dataset.tab;
        this.renderCatalog();
      });
    });

    this.modal.querySelectorAll('.academy-model-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.modal.querySelectorAll('.academy-model-pill').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.modelFilter = btn.dataset.model;
        this.renderCatalog();
      });
    });
  }

  renderCatalog() {
    const tutDone = this.completedTutorials.size;
    const exDone = this.completedExercises.size;
    this.progressEl.textContent = `Progression : ${tutDone}/${DECK_TUTORIALS.length} tutoriels · ${exDone}/${DJ_EXERCISES.length} exercices réussis`;

    this.listEl.innerHTML = '';

    if (this.activeTab === 'tutorials') {
      const items = DECK_TUTORIALS.filter((t) => this.modelFilter === 'all' || t.model === this.modelFilter);
      for (const tut of items) {
        const done = this.completedTutorials.has(tut.id);
        const card = document.createElement('div');
        card.className = `academy-card ${done ? 'completed' : ''}`;
        card.innerHTML = `
          <div class="academy-card-top">
            <span class="academy-badge">${tut.badge}</span>
            <span class="academy-meta">${tut.steps.length} étapes · ${tut.duration} ${done ? '· <strong class="done-tag">✓ Terminé</strong>' : ''}</span>
          </div>
          <h4>${tut.title}</h4>
          <p>${tut.summary}</p>
          <button class="import-btn academy-start-btn">${done ? 'Revoir le tutoriel' : '▶ Démarrer le tutoriel'}</button>
        `;
        card.querySelector('.academy-start-btn').addEventListener('click', () => {
          this.startTutorial(tut.id);
        });
        this.listEl.appendChild(card);
      }
    } else {
      const items = DJ_EXERCISES.filter((e) => this.modelFilter === 'all' || e.model === this.modelFilter);
      for (const ex of items) {
        const done = this.completedExercises.has(ex.id);
        const card = document.createElement('div');
        card.className = `academy-card ${done ? 'completed' : ''}`;
        card.innerHTML = `
          <div class="academy-card-top">
            <span class="academy-badge">${ex.badge}</span>
            <span class="academy-meta">${ex.difficulty} · ${ex.objectives.length} objectifs ${done ? '· <strong class="done-tag">✓ Réussi</strong>' : ''}</span>
          </div>
          <h4>${ex.title}</h4>
          <p>${ex.goal}</p>
          <button class="usb-rb-btn academy-start-btn">${done ? '↻ Refaire l\'exercice' : '🎯 Lancer l\'exercice'}</button>
        `;
        card.querySelector('.academy-start-btn').addEventListener('click', () => {
          this.startExercise(ex.id);
        });
        this.listEl.appendChild(card);
      }
    }
  }

  // ==================== SPOTLIGHT TUTORIAL RUNNER ====================

  startTutorial(tutorialId) {
    const tut = DECK_TUTORIALS.find((t) => t.id === tutorialId);
    if (!tut) return;
    this.stopSession();
    this.modal.classList.add('hidden');
    this.app.setDeckModel(tut.model, true);

    this.activeSession = {
      kind: 'tutorial',
      data: tut,
      stepIdx: 0,
    };
    this._renderTutorialHud();
  }

  _clearSpotlight() {
    if (this._highlightedEl) {
      this._highlightedEl.classList.remove('academy-spotlight');
      this._highlightedEl = null;
    }
  }

  _applySpotlight(selector) {
    this._clearSpotlight();
    if (!selector) return;
    requestAnimationFrame(() => {
      const el = document.querySelector(selector);
      if (el) {
        el.classList.add('academy-spotlight');
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
        this._highlightedEl = el;
      }
    });
  }

  _renderTutorialHud() {
    const s = this.activeSession;
    if (!s || s.kind !== 'tutorial') return;
    const tut = s.data;
    const step = tut.steps[s.stepIdx];
    const isLast = s.stepIdx === tut.steps.length - 1;

    this._applySpotlight(step.selector);

    this.hudEl.classList.remove('hidden');
    this.hudEl.innerHTML = `
      <div class="coach-hud-head">
        <div>
          <span class="academy-badge">${tut.badge}</span>
          <strong class="coach-title">${step.title}</strong>
        </div>
        <span class="coach-step-count mono">${s.stepIdx + 1}/${tut.steps.length}</span>
      </div>
      <p class="coach-body">${step.text}</p>
      <div class="coach-tip">💡 ${step.tip}</div>
      <div class="coach-actions">
        <button class="micro-btn" id="coach-prev" ${s.stepIdx === 0 ? 'disabled' : ''}>← Précédent</button>
        <button class="micro-btn" id="coach-quit">Quitter</button>
        <button class="import-btn" id="coach-next">${isLast ? '✓ Terminer le cours' : 'Suivant →'}</button>
      </div>
    `;

    this.hudEl.querySelector('#coach-prev').addEventListener('click', () => {
      if (s.stepIdx > 0) {
        s.stepIdx--;
        this._renderTutorialHud();
      }
    });
    this.hudEl.querySelector('#coach-quit').addEventListener('click', () => this.stopSession());
    this.hudEl.querySelector('#coach-next').addEventListener('click', () => {
      if (!isLast) {
        s.stepIdx++;
        this._renderTutorialHud();
      } else {
        this.completedTutorials.add(tut.id);
        this._saveProgress();
        this.stopSession();
        this.app.showToast(`🎓 Tutoriel "${tut.title}" terminé ! Passez aux exercices pratiques !`, 4000);
      }
    });
  }

  // ==================== LIVE EXERCISE RUNNER ====================

  async startExercise(exerciseId) {
    const ex = DJ_EXERCISES.find((e) => e.id === exerciseId);
    if (!ex) return;
    this.stopSession();
    this.modal.classList.add('hidden');

    this.app.showToast(`Préparation : ${ex.title}…`, 2500);
    await ex.setup(this.app);

    this.activeSession = {
      kind: 'exercise',
      data: ex,
      passed: new Set(),
      finished: false,
    };

    this._renderExerciseHud();
    this._checkTimer = setInterval(() => this._evaluateExercise(), 200);
  }

  _evaluateExercise() {
    const s = this.activeSession;
    if (!s || s.kind !== 'exercise' || s.finished) return;

    const ex = s.data;
    let changed = false;

    // Sequential objective validation (each step unlocks once previous is done, OR auto-validates in order)
    for (let i = 0; i < ex.objectives.length; i++) {
      const obj = ex.objectives[i];
      if (s.passed.has(obj.id)) continue;
      // Only check the current active step (first uncompleted objective)
      try {
        if (obj.check(this.app)) {
          s.passed.add(obj.id);
          changed = true;
        }
      } catch (_) {}
      break;
    }

    if (changed) {
      if (s.passed.size === ex.objectives.length) {
        s.finished = true;
        this.completedExercises.add(ex.id);
        this._saveProgress();
        clearInterval(this._checkTimer);
        this._checkTimer = null;
        this.app.showToast(`🏆 Exercice réussi : ${ex.title} !`, 4500);
      }
      this._renderExerciseHud();
    }
  }

  _renderExerciseHud() {
    const s = this.activeSession;
    if (!s || s.kind !== 'exercise') return;
    const ex = s.data;
    const total = ex.objectives.length;
    const doneCount = s.passed.size;

    const itemsHtml = ex.objectives.map((obj, idx) => {
      const isDone = s.passed.has(obj.id);
      const isCurrent = !isDone && idx === doneCount;
      return `
        <li class="coach-obj ${isDone ? 'done' : isCurrent ? 'current' : ''}">
          <span class="coach-check">${isDone ? '✓' : isCurrent ? '▶' : '○'}</span>
          <span>${obj.label}</span>
        </li>
      `;
    }).join('');

    this.hudEl.classList.remove('hidden');
    this.hudEl.innerHTML = `
      <div class="coach-hud-head">
        <div>
          <span class="academy-badge">${ex.badge}</span>
          <strong class="coach-title">${ex.title}</strong>
        </div>
        <span class="coach-step-count mono">${doneCount}/${total}</span>
      </div>
      ${s.finished
        ? '<div class="coach-success">🏆 Bravo ! Tous les objectifs de cet exercice sont validés !</div>'
        : `<p class="coach-body">${ex.goal}</p>`
      }
      <ul class="coach-obj-list">${itemsHtml}</ul>
      <div class="coach-actions">
        <button class="micro-btn" id="coach-restart">↻ Recommencer</button>
        <button class="micro-btn" id="coach-open-catalog">🎓 Autres exercices</button>
        <button class="${s.finished ? 'import-btn' : 'micro-btn'}" id="coach-quit">${s.finished ? 'Terminer' : 'Quitter'}</button>
      </div>
    `;

    this.hudEl.querySelector('#coach-restart').addEventListener('click', () => this.startExercise(ex.id));
    this.hudEl.querySelector('#coach-open-catalog').addEventListener('click', () => {
      this.activeTab = 'exercises';
      this.renderCatalog();
      this.modal.classList.remove('hidden');
    });
    this.hudEl.querySelector('#coach-quit').addEventListener('click', () => this.stopSession());
  }

  stopSession() {
    this._clearSpotlight();
    if (this._checkTimer) {
      clearInterval(this._checkTimer);
      this._checkTimer = null;
    }
    this.activeSession = null;
    if (this.hudEl) {
      this.hudEl.classList.add('hidden');
    }
  }
}
