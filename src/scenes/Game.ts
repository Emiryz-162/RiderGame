import Phaser from "phaser";
import { getAudioManager } from "../audio";
import { getMotorcycleTextureKey } from "../assetUrls";

export default class Game extends Phaser.Scene {

    // Player pieces
    public player!: Phaser.Physics.Matter.Image | any;

    // Controls
    public isAccelerating: boolean = false;
    public isGrounded: boolean = false;
    public isGameOver: boolean = false;
    public airTime: number = 0;
    private groundKinVelXAtLaunch: number = 0;
    private lastGroundVelX: number = 0;
    private lastGroundVelY: number = 0;
    private spaceKey!: Phaser.Input.Keyboard.Key;

    // Generation
    private lastTerrainPoint: { x: number, y: number } = { x: 0, y: 500 };
    private terrainGroup: any[] = []; // Store terrain bodies {body, width}
    private terrainSurfaceHintIndex: number = 0;
    private visibleTerrainBuffer: any[] = [];
    private gemGroup: any[] = []; // Store gem bodies

    // Visuals
    private motorcycleSprite!: Phaser.GameObjects.Image;
    private ghostPool: Phaser.GameObjects.Image[] = [];
    private ghostHistory: { x: number; y: number; angle: number }[] = [];
    private ghostFrameCounter: number = 0;
    private lastGhostSampleMs: number = 0;
    private readonly GHOST_COUNT = 8;
    private readonly GHOST_SAMPLE_EVERY = 3; // her 3 frame'de bir snapshot (frame-based fallback)
    private readonly GHOST_SAMPLE_MS = 50;   // time-based: 50ms = ~3 frame @ 60fps
    private graphics!: Phaser.GameObjects.Graphics;
    private bgGraphics!: Phaser.GameObjects.Graphics;
    // Parallax background layers
    private bgStars: { x: number, y: number, r: number }[] = [];
    private bgMountains: { x: number, h: number, w: number, points: { nx: number, ny: number }[] }[] = [];
    private bgMountainsSpan: number = 0;
    private bgMidLayer: { x: number, h: number, w: number, baseOffset: number, points: { nx: number, ny: number }[] }[] = [];
    private bgNearLayer: { x: number, h: number, w: number, baseOffset: number, points: { nx: number, ny: number }[] }[] = [];
    private bgSmoothedCamX: number = 0; // Parallax smoothing için lerp hedefi

    // --- Dynamic background color system ---
    private readonly bgPalette = [
        { r: 8,   g: 22,  b: 92  },  // 0: BLUE   (soğuk, hafif yeşilimsi)
        { r: 100, g: 18,  b: 28  },  // 1: RED    (koyu, hafif turuncumsu)
        { r: 14,  g: 68,  b: 36  },  // 2: GREEN  (koyu, hafif sarımtırak)
        { r: 65,  g: 14,  b: 98  },  // 3: PURPLE (derin, hafif mavimsi)
    ];
    private bgStartColor   = { r: 8, g: 22, b: 92 };
    private bgCurrentColor = { r: 8, g: 22, b: 92 };
    private bgTargetColor  = { r: 8, g: 22, b: 92 };
    private bgColorLerpT   = 1.0;   // 1 = geçiş tamamlandı
    private bgColorLerpDur = 2000;  // ms
    private bgNextColorChangeX = 2000;
    private bgColorHistory: number[] = [3, 0]; // son 2 seçilen index
    private rockPatternWidth: number = 2000;
    private readonly rockPatternCount: number = 5;
    private rockParallaxSpeed: number = 1;
    private rockPatterns: { xOffset: number, rocks: { x: number, h: number, w: number, baseColor: number, polys: { colorOffset: number, points: { nx: number, ny: number }[] }[] }[] }[] = [];
    private sparksEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
    private speedLinesGfx!: Phaser.GameObjects.Graphics;

    // UI
    public flipCount: number = 0;
    public collectedGems: number = 0;
    private airRotationAccumulator: number = 0;
    private lastAirAngle: number = 0;
    private wasAirborne: boolean = false;
    private pendingFlips: number = 0;
    private scoreText!: Phaser.GameObjects.Text;
    private distanceText!: Phaser.GameObjects.Text;
    private speedometerGfx!: Phaser.GameObjects.Graphics;
    private speedLabel!: Phaser.GameObjects.Text;
    private displayedScore: number = -1;
    private displayedDistance: number = -1;
    private displayedSpeedKmh: number = -1;
    private hudLayoutWidth: number = 0;
    private hudLayoutHeight: number = 0;
    private distanceScore: number = 0;
    private speedBonusScore: number = 0;
    private comboWindowMs: number = 0;
    private boostGroup: any[] = [];
    private boostActiveMs: number = 0;
    private readonly boostDuration: number = 4500;
    private readonly boostMaxSpeed: number = 27;
    private descentAllowance: number = 0; // Pixels of descent allowed, earned by climbing up first
    private lastChunkEndSlope: number = 0; // dy/dx continuity hint between generated chunks
    private readonly terrainMinY: number = 280;
    private readonly terrainMaxY: number = 580;
    private nearZoom: number = 0.74;
    private farZoom: number = 0.48;
    private minGameplayZoom: number = 0.48;
    private speedZoomOutMax: number = 0.15;
    private readonly cameraLerp: number = 0.06;
    private readonly cameraBaseY: number = 500;
    private readonly cameraHeightRange: number = 700;
    private readonly cameraHighAltitudeDownOffset: number = 230;
    // Kinematic -> Matter geçişi her cihazda aynı noktada olsun diye 60 Hz bazlı tek adım kullanılır.
    private readonly fixedPhysicsStepDt: number = 1;
    // Launch anında gövdeyi zeminden ayırıp ilk birkaç fizik adımında
    // yatay momentumu korur; solver farklarından doğan sahte hız değişimini engeller.
    private readonly airLaunchClearance: number = 6;
    private readonly airLaunchLockDurationMs: number = 90;
    private airLaunchLockMs: number = 0;
    // Smoothed camera scroll — lerped toward target each frame to avoid snapping
    private camSmoothX: number = 0;
    private camSmoothY: number = 0;
    private camInitialized: boolean = false;
    // Visual-only transform for the sprite — lerped independently from physics body.
    // kinAngle / kinY snap for physics correctness; visualAngle / visualY smooth the mesh.
    private visualAngle: number = 0;
    private visualY: number = 0;
    private visualInitialized: boolean = false;
    // Current dt stored so helper methods can access it without changing signatures
    private currentDt: number = 1;
    private lastTerrainGenTime: number = 0;
    // Kinematic motor state
    private kinX: number = 200;
    private kinY: number = 465;
    private kinAngle: number = 0;
    private kinVelX: number = 0;
    private kinVelY: number = 0;
    private kinAngularVel: number = 0;
    private kinOnGround: boolean = false;
    private wheelBottomFromCOM: number = 20;
    private readonly wheelRadius: number = 22;
    private backWheelLocal = new Phaser.Math.Vector2();
    private frontWheelLocal = new Phaser.Math.Vector2();

    // Parkour System State
    private parkourState: 'FLAT' | 'OBSTACLE' = 'FLAT';
    private parkourBag: number[] = []; // Shuffle-bag for fair random parkour selection

    // Motor sabitleri
    private readonly maxGroundSpeed: number = 24;
    private readonly minGroundCruiseSpeed: number = 2.4;
    private readonly upwardLaunchCarry: number = 0.22;
    private readonly airSpinSpeed: number = -0.07;
    private readonly airSpinLerp: number = 0.08;
    private readonly airSpinDamping: number = 0.89;
    private readonly airDrag: number = 0.9988;
    private readonly landingContactAbove: number = 28;
    private readonly landingContactBelow: number = 32;
    private readonly noCrashTiltFromRoad: number = Math.PI * 0.44;  // ~79° — yokuşa yakın iniş güvenli
    private readonly maxLandingTiltFromRoad: number = Math.PI * 0.55; // ~99° — neredeyse ters dönmedikçe
    private readonly maxLandingNormalSpeed: number = 48.0;  // Yokuşta vx+vy toplandığı için yüksek tutuldu
    private readonly maxLandingAngularSpeed: number = 1.0;
    private readonly fallDeathY: number = 1650;
    private readonly tutorialFlipPromptAirMs: number = 100;
    private readonly rescueAirMinMs: number = 50;
    private readonly rescueAirMaxMs: number = 500;
    private readonly stuckAirMs: number = 2500;
    private readonly audio = getAudioManager();
    private mode: "game" | "tutorial" = "game";
    private tutorialStep: number = 0;
    private tutorialPromptActive: boolean = false;
    private tutorialFlipWindowShown: boolean = false;
    private tutorialCompleted: boolean = false;
    private tutorialExitToMenuOnDismiss: boolean = false;
    private tutorialOverlayBg!: Phaser.GameObjects.Rectangle;
    private tutorialOverlayTitle!: Phaser.GameObjects.Text;
    private tutorialOverlayBody!: Phaser.GameObjects.Text;
    private tutorialOverlayHint!: Phaser.GameObjects.Text;

    constructor() {
        super("Game");
    }

    preload() {
        // Motorcycle textures are preloaded in Boot via asset-pack.json.
    }

    private getSelectedMotorcycleTextureKey(): string {
        const desiredKey = getMotorcycleTextureKey(localStorage.getItem("selectedSkin"));
        return this.textures.exists(desiredKey) ? desiredKey : "motorcycle_blue";
    }

    create(data?: { mode?: "tutorial" }) {
        this.mode = data?.mode === "tutorial" ? "tutorial" : "game";
        this.tutorialStep = 0;
        this.tutorialPromptActive = false;
        this.tutorialFlipWindowShown = false;
        this.tutorialCompleted = false;
        this.tutorialExitToMenuOnDismiss = false;
        // --- Reset State on Restart ---
        this.isAccelerating = false;
        this.isGrounded = false;
        this.isGameOver = false;
        this.airTime = 0;
        this.flipCount = 0;
        this.collectedGems = 0;
        this.airRotationAccumulator = 0;
        this.lastAirAngle = 0;
        this.wasAirborne = false;
        this.pendingFlips = 0;
        this.displayedScore = -1;
        this.displayedDistance = -1;
        this.displayedSpeedKmh = -1;
        this.hudLayoutWidth = 0;
        this.hudLayoutHeight = 0;
        this.distanceScore = 0;
        this.speedBonusScore = 0;
        this.comboWindowMs = 0;
        this.boostActiveMs = 0;
        if (this.boostGroup && this.boostGroup.length > 0) {
            this.boostGroup.forEach(b => this.matter.world.remove(b));
        }
        this.boostGroup = [];
        this.ghostHistory = [];
        this.ghostFrameCounter = 0;
        this.lastGhostSampleMs = 0;
        this.ghostPool = [];
        this.descentAllowance = 0;
        this.lastChunkEndSlope = 0;
        this.lastTerrainGenTime = 0;
        this.kinX = 200;
        this.kinY = 465;
        this.kinAngle = 0;
        this.kinVelX = 10;
        this.kinVelY = 0;
        this.kinAngularVel = 0;
        this.kinOnGround = false;
        this.camInitialized = false;
        this.visualAngle = 0;
        this.visualY = 0;
        this.visualInitialized = false;
        this.currentDt = 1;
        this.airLaunchLockMs = 0;
        this.lastGroundVelX = this.kinVelX;
        this.lastGroundVelY = 0;

        this.parkourState = 'FLAT';

        // --- DYNAMIC CAMERA SCALING FOR MOBILE ---
        // Zoom = 0.42/0.28 → fiziksel piksel/oyun birimi = 0.42×DPR = 0.84 (DPR=2'de 1'in altı → bulanık).
        // Zoom = 0.56/0.38 → fiziksel piksel/oyun birimi = 0.56×2 = 1.12 → net render, yeterli görüş alanı.
        if (window.innerWidth <= 768) {
            this.nearZoom = 0.58;
            this.farZoom = 0.5;
            this.minGameplayZoom = 0.48;
            this.speedZoomOutMax = 0.07;
        } else {
            // Desktop/Tablet Landscape: Normal zoom
            this.nearZoom = 0.74;
            this.farZoom = 0.48;
            this.minGameplayZoom = 0.48;
            this.speedZoomOutMax = 0.15;
        }

        // Ensure old terrain physics bodies are removed from world (Matter.js caches static bodies across scene restarts sometimes)
        if (this.terrainGroup && this.terrainGroup.length > 0) {
            this.terrainGroup.forEach(t => this.matter.world.remove(t.body));
        }
        this.terrainGroup = [];
        this.terrainSurfaceHintIndex = 0;
        this.visibleTerrainBuffer = [];

        if (this.gemGroup && this.gemGroup.length > 0) {
            this.gemGroup.forEach(g => this.matter.world.remove(g));
        }
        this.gemGroup = [];

        this.lastTerrainPoint = { x: 0, y: 500 };

        // Ensure physics is running if it was paused previously
        this.matter.world.resume();

        // Solver ayarlarını cihazdan bağımsız tut.
        // Farklı iterasyon sayıları launch anında desktop'ta hız kazanımı,
        // mobilde ise hız kaybı üretiyordu.
        this.matter.world.engine.positionIterations = 12;
        this.matter.world.engine.velocityIterations = 8;
        this.matter.world.engine.constraintIterations = 3;

        // Zoom out camera slightly so player can see more of the upcoming track
        this.cameras.main.setZoom(this.nearZoom);

        // Create a dedicated UI Camera that doesn't zoom or pan
        const uiCamera = this.cameras.add(0, 0, this.cameras.main.width, this.cameras.main.height);

        // Dark neon background color like the Rider game
        this.cameras.main.setBackgroundColor(0x0a0014);

        // Background graphics layer (draw order: behind terrain)
        this.bgGraphics = this.add.graphics();
        this.bgGraphics.setDepth(-10);
        this.bgGraphics.setScrollFactor(0); // Manually apply parallax each frame

        // --- Generate parallax background data ---
        const W = this.scale.width;

        // Layer 1: Tiny ambient stars (spread across a wide world span for wrapping)
        this.bgStars = [];
        for (let i = 0; i < 120; i++) {
            this.bgStars.push({
                x: Math.random() * W * 8,
                y: 0.05 + Math.random() * 0.55, // As fraction of screen height
                r: 0.5 + Math.random() * 1.5
            });
        }

        // Layer 2: Distant huge mountains (silhouettes, trapezoids and chains)
        this.bgMountainsSpan = W * 8;
        this.bgMountains = [];
        let mx = 0;
        while (mx < this.bgMountainsSpan) {
            const mw = 300 + Math.random() * 500;
            const h = 0.3 + Math.random() * 0.4;

            const numPeaks = Phaser.Math.Between(1, 3);
            const points: { nx: number, ny: number }[] = [];
            points.push({ nx: 0, ny: 0 }); // Base left

            const peakWidth = 1 / numPeaks;
            for (let p = 0; p < numPeaks; p++) {
                const startX = p * peakWidth;
                const endX = (p + 1) * peakWidth;

                // Valley between peaks if not first
                if (p > 0) {
                    points.push({ nx: startX, ny: 0.2 + Math.random() * 0.3 });
                }

                const plateauStartX = startX + peakWidth * (0.15 + Math.random() * 0.2);
                const plateauEndX = endX - peakWidth * (0.15 + Math.random() * 0.2);
                const peakH = 0.5 + Math.random() * 0.5; // Relative to overall height 'h'

                points.push({ nx: plateauStartX, ny: peakH });
                points.push({ nx: plateauEndX, ny: peakH });
            }
            points.push({ nx: 1, ny: 0 }); // Base right

            this.bgMountains.push({ x: mx, h: h, w: mw, points });
            mx += mw * 0.6 + Math.random() * 100;
        }

        // Layer MID: orta mesafe silüetler (bina/kaya/basamak varyasyonları)
        this.bgMidLayer = [];
        {
            let midX = 0;
            while (midX < this.bgMountainsSpan) {
                const mw = 250 + Math.random() * 350;
                const mh = 0.15 + Math.random() * 0.15;          // H'nin %15–30'u
                const baseOffset = (Math.random() - 0.5) * 30;   // ±15px horizon offset
                const shapeType = Math.floor(Math.random() * 3);
                const pts: { nx: number, ny: number }[] = [];

                if (shapeType === 0) {
                    // Düz tepeli trapezoid (bina)
                    const l = 0.05 + Math.random() * 0.15;
                    const r = 1 - 0.05 - Math.random() * 0.15;
                    const pH = 0.70 + Math.random() * 0.30;
                    pts.push({ nx: 0, ny: 0 }, { nx: l, ny: pH }, { nx: r, ny: pH }, { nx: 1, ny: 0 });
                } else if (shapeType === 1) {
                    // Tek tepe (kaya/dağ)
                    const px = 0.30 + Math.random() * 0.40;
                    const pH = 0.80 + Math.random() * 0.20;
                    pts.push({ nx: 0, ny: 0 }, { nx: px, ny: pH }, { nx: 1, ny: 0 });
                } else {
                    // Basamaklı şekil (iki katlı bina/uçurum)
                    const s1 = 0.12 + Math.random() * 0.10;
                    const s2 = s1 + 0.20 + Math.random() * 0.15;
                    const s3 = s2 + 0.22 + Math.random() * 0.18;
                    const h1 = 0.40 + Math.random() * 0.20;
                    const h2 = 0.70 + Math.random() * 0.30;
                    pts.push(
                        { nx: 0, ny: 0 }, { nx: s1, ny: h1 }, { nx: s2, ny: h1 },
                        { nx: s2, ny: h2 }, { nx: s3, ny: h2 }, { nx: 1, ny: 0 }
                    );
                }
                this.bgMidLayer.push({ x: midX, h: mh, w: mw, baseOffset, points: pts });
                midX += mw * 0.5 + 60 + Math.random() * 140;
            }
        }

        // Layer NEAR: yakın geometrik silüetler (köşeli kaya/blok varyasyonları)
        this.bgNearLayer = [];
        {
            let nearX = 0;
            while (nearX < this.bgMountainsSpan) {
                const nw = 100 + Math.random() * 220;
                const nh = 0.06 + Math.random() * 0.10;          // H'nin %6–16'sı
                const baseOffset = (Math.random() - 0.5) * 40;   // ±20px horizon offset
                const shapeType = Math.floor(Math.random() * 3);
                const pts: { nx: number, ny: number }[] = [];

                if (shapeType === 0) {
                    // Sivri üçgen (kaya)
                    const px = 0.35 + Math.random() * 0.30;
                    pts.push({ nx: 0, ny: 0 }, { nx: px, ny: 1 }, { nx: 1, ny: 0 });
                } else if (shapeType === 1) {
                    // Geniş düz blok (platform)
                    const ins = 0.04 + Math.random() * 0.06;
                    const topH = 0.75 + Math.random() * 0.25;
                    pts.push({ nx: 0, ny: 0 }, { nx: ins, ny: topH }, { nx: 1 - ins, ny: topH }, { nx: 1, ny: 0 });
                } else {
                    // Düzensiz 3 noktalı silüet
                    const n1 = 0.10 + Math.random() * 0.15;
                    const n2 = 0.45 + Math.random() * 0.20;
                    const h1 = 0.60 + Math.random() * 0.40;
                    const h2 = 0.35 + Math.random() * 0.30;
                    const h3 = 0.70 + Math.random() * 0.30;
                    pts.push(
                        { nx: 0, ny: 0 }, { nx: n1, ny: h1 }, { nx: n2, ny: h2 },
                        { nx: n2 + 0.20, ny: h3 }, { nx: 1, ny: 0 }
                    );
                }
                this.bgNearLayer.push({ x: nearX, h: nh, w: nw, baseOffset, points: pts });
                nearX += nw * 0.4 + 30 + Math.random() * 100;
            }
        }

        // Layer 3 is the dark road fill (painted in drawNeonGraphics below the road)

        // Layer 4: Bottom parallax rocks
        // Maintain 3 repeating patterns for an infinite sequence loop
        this.rockPatternWidth = Math.max(2000, W);
        this.rockPatterns = [];
        const rockColors = [0x0a3b80, 0x13509d, 0x0a2b63, 0x1a66c4]; // Slightly brighter blue shades

        // Pre-build multiple rock patterns once. No runtime generation.
        const isMobileRocks = window.innerWidth <= 768; // Mobilede 2 facet (4 yerine) — %50 az draw call
        for (let i = 0; i < this.rockPatternCount; i++) {
            let rocksInPattern: { x: number, h: number, w: number, baseColor: number, polys: { colorOffset: number, points: { nx: number, ny: number }[] }[] }[] = [];
            let rx = 0;
            while (rx < this.rockPatternWidth) {
                const rw = 260 + Math.random() * 220;
                const rh = 0.28 + Math.random() * 0.28; // 28-56% of screen height (was 12-30%)

                const polys = [];
                // Generate faceted trapezoidal rocks
                // Bottom vertices use ny: -1.2 so they extend well below the screen edge (never visible)
                const bL = { nx: 0, ny: -1.2 };
                const bR = { nx: 1, ny: -1.2 };
                const tL = { nx: 0.2 + Math.random() * 0.15, ny: 0.8 + Math.random() * 0.2 };
                const tR = { nx: 0.65 + Math.random() * 0.15, ny: 0.8 + Math.random() * 0.2 };

                const v1 = { nx: 0.3 + Math.random() * 0.1, ny: 0.4 + Math.random() * 0.2 };
                const v2 = { nx: 0.6 + Math.random() * 0.1, ny: 0.3 + Math.random() * 0.2 };
                const bottomCenter = { nx: 0.45 + Math.random() * 0.1, ny: -1.2 };

                // Left facet (brightest) — her zaman
                polys.push({ colorOffset: 1.3, points: [bL, bottomCenter, v1, tL] });
                if (!isMobileRocks) {
                    // Top-mid ve mid-bottom facet — sadece masaüstü
                    polys.push({ colorOffset: 1.15, points: [tL, v1, v2, tR] });
                    polys.push({ colorOffset: 0.95, points: [v1, bottomCenter, v2] });
                }
                // Right facet (shadow) — her zaman
                polys.push({ colorOffset: 0.65, points: [bottomCenter, bR, tR, v2] });

                rocksInPattern.push({
                    x: rx,
                    h: rh,
                    w: rw,
                    baseColor: Phaser.Math.RND.pick(rockColors),
                    polys: polys
                });
                rx += 170 + Math.random() * 110;
            }
            this.rockPatterns.push({ xOffset: i * this.rockPatternWidth, rocks: rocksInPattern });
        }

        // Neon Graphics layer
        this.graphics = this.add.graphics();
        this.graphics.setDepth(10); // draw above everything
        uiCamera.ignore(this.graphics); // UI camera shouldn't draw gameplay lines
        uiCamera.ignore(this.bgGraphics);

        // Particles
        this.sparksEmitter = this.add.particles(0, 0, 'dummy', {
            speed: { min: 50, max: 200 },
            angle: { min: -180, max: 0 },
            scale: { start: 1, end: 0 },
            blendMode: 'ADD',
            lifespan: 300,
            tint: [0xffffff, 0x00ffff, 0xff00ff],
            emitting: false
        });

        // Generate a simple white square texture for particles if it doesn't exist
        if (!this.textures.exists('spark')) {
            const g = this.make.graphics({});
            g.fillStyle(0xffffff, 1);
            g.fillRect(0, 0, 4, 4);
            g.generateTexture('spark', 4, 4);
        }
        this.sparksEmitter.setTexture('spark');
        this.sparksEmitter.setDepth(15);


        // Tail ribbon — arka tekerden uzayan ince kuyruk

        // Speed lines — ekran uzayında yatay çizgiler
        this.speedLinesGfx = this.add.graphics();
        this.speedLinesGfx.setScrollFactor(0);
        this.speedLinesGfx.setDepth(12);

        // Setup simple input
        this.input.on('pointerdown', () => {
            if (this.tutorialPromptActive) {
                this.dismissTutorialPrompt();
                return;
            }
            this.audio.unlockFromUserGesture();
            this.isAccelerating = true;
        });
        this.input.on('pointerup', () => this.isAccelerating = false);

        // Explicitly capture Spacebar to prevent it from scrolling the browser and breaking the RAF loop
        this.input.keyboard!.addCapture(Phaser.Input.Keyboard.KeyCodes.SPACE);
        this.spaceKey = this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);

        this.createPlayer();
        uiCamera.ignore(this.player);

        const motorcycleTextureKey = this.getSelectedMotorcycleTextureKey();

        // Motorcycle sprite (replaces procedural neon drawing)
        this.motorcycleSprite = this.add.image(200, 465, motorcycleTextureKey);
        this.motorcycleSprite.setDepth(11);
        this.motorcycleSprite.setScale(0.36);
        uiCamera.ignore(this.motorcycleSprite);

        // Ghost trail pool — motor klonları, arkada kaybolarak trail oluşturur
        for (let i = 0; i < this.GHOST_COUNT; i++) {
            const g = this.add.image(0, 0, motorcycleTextureKey);
            g.setScale(0.36);
            g.setAlpha(0);
            g.setDepth(10.5 - i * 0.05);
            g.setVisible(false);
            uiCamera.ignore(g);
            this.ghostPool.push(g);
        }
        this.installTextStateHook();
        this.audio.startMusic("game");
        this.audio.stopEngine();

        // Initial terrain setup
        if (this.mode === "tutorial") {
            this.generateTutorialTerrain();
        } else {
            this.generateTerrain(2000, true);
        }

        // Başlangıçta zemine oturt ve stick modunu aktif et.
        const initialSurface = this.getTerrainSurfaceAt(this.kinX);
        if (initialSurface) {
            this.kinY = initialSurface.y - this.wheelBottomFromCOM;
            this.kinAngle = initialSurface.angle;
            this.kinOnGround = true;
            this.snapBodyToKinematic(this.player.body as any);
        } else {
            this.kinOnGround = false;
        }

        // UI
        const cx = this.scale.width / 2;
        this.scoreText = this.add.text(cx, 40, '0', {
            fontSize: '48px',
            fontFamily: 'Arial Black, Arial, sans-serif',
            fontStyle: 'bold',
            color: '#ffffff',
            stroke: '#000000',
            strokeThickness: 8,
            resolution: window.devicePixelRatio
        }).setOrigin(0.5, 0).setScrollFactor(0).setDepth(100);

        this.distanceText = this.add.text(cx, 98, '0m', {
            fontSize: '18px',
            fontFamily: 'Orbitron, Arial, sans-serif',
            color: 'rgba(255,255,255,0.55)',
            stroke: '#000000',
            resolution: window.devicePixelRatio,
            strokeThickness: 4
        }).setOrigin(0.5, 0).setScrollFactor(0).setDepth(100);

        this.speedometerGfx = this.add.graphics().setScrollFactor(0).setDepth(100);

        this.speedLabel = this.add.text(0, 0, '', {
            fontSize: '20px',
            fontFamily: 'Orbitron, Arial, sans-serif',
            fontStyle: 'bold',
            color: '#ffffff',
            stroke: '#000000',
            strokeThickness: 4,
            resolution: window.devicePixelRatio,
        }).setOrigin(0.5, 0.5).setScrollFactor(0).setDepth(101);

        this.createTutorialOverlay();

        // Tell the main zoomed camera to ignore UI text elements so they don't get scaled down
        this.cameras.main.ignore([this.scoreText, this.speedLinesGfx, this.distanceText, this.speedometerGfx, this.speedLabel]);
        this.cameras.main.ignore([this.tutorialOverlayBg, this.tutorialOverlayTitle, this.tutorialOverlayBody, this.tutorialOverlayHint]);
        // Tell the UI camera to ignore the sparks
        uiCamera.ignore(this.sparksEmitter);

        this.events.on(Phaser.Scenes.Events.PAUSE, this.onScenePause, this);
        this.events.on(Phaser.Scenes.Events.RESUME, this.onSceneResume, this);
        this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onSceneShutdown, this);
        if (this.mode === "tutorial") {
            const isMobile = window.matchMedia('(pointer: coarse)').matches;
            this.showTutorialPrompt(
                "Hold To Ride",
                isMobile
                    ? "Hold anywhere on the screen to accelerate. Ride forward and get comfortable with the bike."
                    : "Hold the screen or press Space to accelerate. Ride forward and get comfortable with the bike."
            );
        }

        // Gem toplama ve crash detection artık update() içinde kinematic olarak yapılıyor.
    }

    private onScenePause() {
        this.audio.stopEngine();
    }

    private onSceneResume() {
        this.audio.unlockFromUserGesture();
    }

    private onSceneShutdown() {
        this.audio.stopEngine();
        if (this.speedLinesGfx) this.speedLinesGfx.clear();
        this.events.off(Phaser.Scenes.Events.PAUSE, this.onScenePause, this);
        this.events.off(Phaser.Scenes.Events.RESUME, this.onSceneResume, this);
    }

    private createTutorialOverlay() {
        const isMobile = window.matchMedia('(pointer: coarse)').matches;
        const wrapW = Math.min(this.scale.width * 0.78, 520);

        // Background height is a placeholder — resized dynamically in showTutorialPrompt
        this.tutorialOverlayBg = this.add.rectangle(
            this.scale.width / 2,
            this.scale.height / 2,
            Math.min(this.scale.width * 0.88, 640),
            200,
            0x02040b,
            0.88
        ).setScrollFactor(0).setDepth(220).setVisible(false);
        this.tutorialOverlayBg.setStrokeStyle(2, 0xffffff, 0.18);

        this.tutorialOverlayTitle = this.add.text(this.scale.width / 2, this.scale.height / 2, "", {
            fontSize: isMobile ? "20px" : "28px",
            fontFamily: "Orbitron, Arial Black, sans-serif",
            fontStyle: "bold",
            color: "#ffffff",
            align: "center",
            wordWrap: { width: wrapW },
            resolution: window.devicePixelRatio
        }).setOrigin(0.5).setScrollFactor(0).setDepth(221).setVisible(false);

        this.tutorialOverlayBody = this.add.text(this.scale.width / 2, this.scale.height / 2, "", {
            fontSize: isMobile ? "13px" : "18px",
            fontFamily: "Orbitron, Arial, sans-serif",
            color: "rgba(255,255,255,0.82)",
            align: "center",
            wordWrap: { width: wrapW },
            resolution: window.devicePixelRatio
        }).setOrigin(0.5).setScrollFactor(0).setDepth(221).setVisible(false);

        this.tutorialOverlayHint = this.add.text(this.scale.width / 2, this.scale.height / 2, "Tap to continue", {
            fontSize: isMobile ? "11px" : "14px",
            fontFamily: "Orbitron, Arial, sans-serif",
            color: "rgba(255,255,255,0.56)",
            align: "center",
            resolution: window.devicePixelRatio
        }).setOrigin(0.5).setScrollFactor(0).setDepth(221).setVisible(false);
    }

    private showTutorialPrompt(title: string, body: string) {
        if (this.mode !== "tutorial") return;
        this.tutorialPromptActive = true;
        this.isAccelerating = false;
        this.audio.stopEngine();
        this.matter.world.pause();

        // Set text first so Phaser can measure rendered heights
        this.tutorialOverlayTitle.setText(title).setVisible(true);
        this.tutorialOverlayBody.setText(body).setVisible(true);
        this.tutorialOverlayHint.setVisible(true);

        // Dynamic layout — stack title → body → hint with a fixed gap so they
        // never overlap regardless of font size, line count or screen height.
        const cx  = this.scale.width / 2;
        const cy  = this.scale.height / 2;
        const gap = 14;
        const titleH = this.tutorialOverlayTitle.height;
        const bodyH  = this.tutorialOverlayBody.height;
        const hintH  = this.tutorialOverlayHint.height;
        const totalH = titleH + gap + bodyH + gap + hintH;
        const startY = cy - totalH / 2;

        this.tutorialOverlayTitle.setPosition(cx, startY + titleH / 2);
        this.tutorialOverlayBody.setPosition(cx,  startY + titleH + gap + bodyH / 2);
        this.tutorialOverlayHint.setPosition(cx,  startY + titleH + gap + bodyH + gap + hintH / 2);

        // Resize the background card to snugly wrap all content
        const bgPad = 28;
        const bgH = Math.min(totalH + bgPad * 2, this.scale.height * 0.88);
        const bgW = Math.min(this.scale.width * 0.88, 640);
        this.tutorialOverlayBg.setSize(bgW, bgH).setPosition(cx, cy).setVisible(true);
    }

    private dismissTutorialPrompt() {
        if (!this.tutorialPromptActive) return;
        this.tutorialPromptActive = false;
        this.tutorialOverlayBg.setVisible(false);
        this.tutorialOverlayTitle.setVisible(false);
        this.tutorialOverlayBody.setVisible(false);
        this.tutorialOverlayHint.setVisible(false);
        this.matter.world.resume();
        this.audio.unlockFromUserGesture();
        if (this.tutorialExitToMenuOnDismiss) {
            this.tutorialExitToMenuOnDismiss = false;
            this.scene.start("Menu", { fromTutorial: true });
        }
    }

    private updateTutorialFlow() {
        if (this.mode !== "tutorial" || this.tutorialPromptActive || this.isGameOver || this.tutorialCompleted) return;

        if (this.tutorialStep === 0 && this.kinX > 820) {
            this.tutorialStep = 1;
            this.showTutorialPrompt(
                "Score And Distance",
                "The big number is your score. The meter count shows distance traveled. You build score by riding farther, collecting gems and landing flips."
            );
            return;
        }

        if (!this.tutorialFlipWindowShown && !this.kinOnGround && this.airTime > this.tutorialFlipPromptAirMs) {
            this.tutorialFlipWindowShown = true;
            this.tutorialStep = 2;
            const isMobile = window.matchMedia('(pointer: coarse)').matches;
            this.showTutorialPrompt(
                "Do A Flip",
                isMobile
                    ? "When you tap again, hold the screen while airborne to spin. Land the flip cleanly to finish the tutorial."
                    : "When you tap again after this prompt, hold the screen or Space in the air to spin. Land the flip cleanly to finish the tutorial."
            );
            return;
        }

        if (this.tutorialFlipWindowShown && this.flipCount > 0 && this.kinOnGround) {
            this.completeTutorial();
        }
    }

    private completeTutorial() {
        if (this.tutorialCompleted) return;
        this.tutorialCompleted = true;
        this.tutorialExitToMenuOnDismiss = true;
        this.showTutorialPrompt(
            "Tutorial Complete",
            "Nice. You can ride, read the HUD and land flips. Tap to head back to the menu."
        );
    }

    private generateTutorialTerrain() {
        this.lastTerrainPoint = { x: 0, y: 500 };

        const drawFlat = (width: number) => {
            const start = { ...this.lastTerrainPoint };
            const end = { x: start.x + width, y: start.y };
            this.createStaticLine(start, end);
            this.lastTerrainPoint = end;
        };

        const drawSineHill = (width: number, height: number) => {
            const startX = this.lastTerrainPoint.x;
            const baseY = this.lastTerrainPoint.y;
            const steps = Math.max(12, Math.ceil(width / 18));
            let prev = { x: startX, y: baseY };
            for (let i = 1; i <= steps; i++) {
                const t = i / steps;
                const raw = Math.sin(t * Math.PI);
                const next = {
                    x: startX + t * width,
                    y: baseY - raw * raw * height
                };
                this.createStaticLine(prev, next);
                prev = next;
            }
            this.lastTerrainPoint = prev;
        };

        drawFlat(900);
        drawSineHill(820, 150);
        drawFlat(380);
        drawSineHill(720, 120);
        drawFlat(360);

        const rampBase = { ...this.lastTerrainPoint };
        const rampPeak = { x: rampBase.x + 520, y: rampBase.y - 250 };
        const rampSteps = 24;
        let prevRamp = rampBase;
        for (let i = 1; i <= rampSteps; i++) {
            const t = i / rampSteps;
            const ease = 1 - Math.cos(t * Math.PI / 2);
            const next = {
                x: rampBase.x + t * 520,
                y: rampBase.y + (rampPeak.y - rampBase.y) * ease
            };
            this.createStaticLine(prevRamp, next);
            prevRamp = next;
        }

        const landingStart = { x: rampPeak.x + 360, y: rampBase.y + 70 };
        const landingEnd = { x: landingStart.x + 980, y: rampBase.y };
        this.createStaticLine(landingStart, landingEnd);
        this.lastTerrainPoint = landingEnd;
        drawFlat(1800);
    }


    installTextStateHook() {
        (window as any).render_game_to_text = () => {
            const b = this.player?.body as any;
            const px = this.player ? this.player.x : 0;
            const py = this.player ? this.player.y : 0;
            const vx = this.kinOnGround ? this.kinVelX : (b ? b.velocity.x : 0);
            const vy = this.kinOnGround ? this.kinVelY : (b ? b.velocity.y : 0);
            const av = this.kinOnGround ? this.kinAngularVel : (b ? b.angularVelocity : 0);

            const nearbyTerrain = this.terrainGroup
                .filter(t => t.isLine && t.p1 && t.p2 && t.p2.x >= px - 400 && t.p1.x <= px + 800)
                .slice(0, 12)
                .map(t => ({
                    x1: Math.round(t.p1.x),
                    y1: Math.round(t.p1.y),
                    x2: Math.round(t.p2.x),
                    y2: Math.round(t.p2.y)
                }));

            const nearbyGems = this.gemGroup
                .filter(g => !g.isCollected && Math.abs(g.position.x - px) < 900)
                .slice(0, 10)
                .map(g => ({
                    x: Math.round(g.position.x),
                    y: Math.round(g.position.y)
                }));

            return JSON.stringify({
                mode: this.isGameOver ? "game_over" : "gameplay",
                coords: "origin top-left, +x right, +y down",
                player: {
                    x: Math.round(px),
                    y: Math.round(py),
                    vx: Number(vx.toFixed(3)),
                    vy: Number(vy.toFixed(3)),
                    angle: Number(this.kinAngle.toFixed(3)),
                    av: Number(av.toFixed(3)),
                    grounded: this.isGrounded,
                    accelerating: this.isAccelerating
                },
                score: {
                    flips: this.flipCount,
                    gems: this.collectedGems
                },
                nearbyTerrain,
                nearbyGems
            });
        };
    }

    createPlayer() {
        const startX = 200;
        // Spawn exactly on top of the initial flat terrain (Y=500, thickness=10)
        // Wheels go down by 15, radius is 15. So chassis Y needs to be around 465-470
        const startY = 465;

        const group = this.matter.world.nextGroup(true);

        const MatterLib = (Phaser.Physics.Matter as any).Matter;
        const bodies = MatterLib.Bodies;

        const chassisBody = bodies.rectangle(startX, startY, 70, 10, {
            label: 'chassis',
            isSensor: true,
            chamfer: { radius: 5 } // Rounded edges so it doesn't catch on terrain seams
        });

        const backWheelBody = bodies.circle(startX - 35, startY + 15, this.wheelRadius, {
            label: 'wheel',
            friction: 0.45,
            frictionStatic: 0.90,
            restitution: 0
        });

        const frontWheelBody = bodies.circle(startX + 35, startY + 15, this.wheelRadius, {
            label: 'wheel',
            friction: 0.45,
            frictionStatic: 0.90,
            restitution: 0
        });

        const compoundBody = MatterLib.Body.create({
            parts: [chassisBody, backWheelBody, frontWheelBody],
            mass: 2,
            frictionAir: 0,
            collisionFilter: { group: group },
            restitution: 0,
            plugin: { matterWrap: undefined }
        });
        (compoundBody as any).slop = 0.10;
        (compoundBody as any).ignoreGravity = true;

        this.player = this.matter.add.gameObject(this.add.rectangle(startX, startY, 2, 2, 0x000000, 0), compoundBody);
        (this.player as any).setVisible(false); // Rectangle is dummy; motorcycle is drawn via motorcycleSprite
        this.backWheelLocal.set(
            backWheelBody.position.x - compoundBody.position.x,
            backWheelBody.position.y - compoundBody.position.y
        );
        this.frontWheelLocal.set(
            frontWheelBody.position.x - compoundBody.position.x,
            frontWheelBody.position.y - compoundBody.position.y
        );

        // Kinematic başlangıç konumunu compound body CoM'una göre ayarla
        // Tekerlek alt noktası = startY + 15 (wheel center) + 22 (radius) = startY + 37
        const wheelBottomY = startY + 37;
        this.wheelBottomFromCOM = wheelBottomY - compoundBody.position.y;
        this.kinX = startX;
        this.kinY = compoundBody.position.y;
    }

    generateTerrain(distanceToGenerate: number, isInitial: boolean = false) {

        let startX = this.lastTerrainPoint.x;
        let endX = startX + distanceToGenerate;

        if (isInitial) {
            // Create a reliable flat start area
            let p1 = { ...this.lastTerrainPoint };
            let p2 = { x: p1.x + 700, y: p1.y };

            this.createStaticLine(p1, p2);

            this.lastTerrainPoint = p2;
            startX = this.lastTerrainPoint.x;
        }

        let safetyIterations = 0;
        const maxIterations = 8; // hard cap to avoid long blocking generation loops
        while (this.lastTerrainPoint.x < endX && safetyIterations < maxIterations) {
            safetyIterations++;

            let p1 = { ...this.lastTerrainPoint };
            let splinesData: { points: Phaser.Math.Vector2[], multiplier: number, bypassSlopeClamp?: boolean }[] = [];

            if (this.parkourState === 'FLAT') {
                // Generate a short flat road section
                splinesData.push({
                    points: [
                        new Phaser.Math.Vector2(p1.x, p1.y),
                        new Phaser.Math.Vector2(p1.x + 800, p1.y) // short length to keep action frequent
                    ], multiplier: 0.5
                });
                this.parkourState = 'OBSTACLE';
            } else {
                // Shuffle-bag selection: every parkour type appears before any repeats
                const parkourType = this.drawNextParkour();

                if (parkourType === 3) {
                    // Parkour 3: Triangle Ramp (no base line)
                    // Two straight angled sides meeting at a peak. Motor launches off the top.
                    const triBaseW = 700;   // narrower base = steeper slopes on both sides
                    const triHeight = 750;   // how high the peak rises above road
                    // FIRST: draw a short flat approach so there's no gap before the triangle
                    this.createStaticLine({ x: p1.x, y: p1.y }, { x: p1.x + 400, y: p1.y });
                    const triStartX = p1.x + 400; // triangle base starts right here, no gap!

                    const peakX = triStartX + triBaseW;   // X of the peak
                    const peakY = p1.y - triHeight;       // Y of the peak

                    // Left incline: ground → peak (motor climbs this)
                    // SMOOTH ENTRY: 1 - cos easing applied here instead of linear t
                    const leftSteps = 50;
                    for (let i = 0; i < leftSteps; i++) {
                        const t1 = i / leftSteps;
                        const t2 = (i + 1) / leftSteps;
                        // y(t) = 1 - Math.cos(t * PI / 2) gives smooth horizontal start that bends into a straight line
                        const ease1 = 1 - Math.cos(t1 * Math.PI / 2);
                        const ease2 = 1 - Math.cos(t2 * Math.PI / 2);

                        this.createStaticLine(
                            { x: triStartX + t1 * triBaseW, y: p1.y + (peakY - p1.y) * ease1 },
                            { x: triStartX + t2 * triBaseW, y: p1.y + (peakY - p1.y) * ease2 }
                        );
                    }

                    // Right decline: peak → ground (disconnected landing)
                    // SMOOTH EXIT: sin easing so it rounds out at the flat bottom
                    const triLaunchGap = 150;
                    const triLandingDrop = 90;
                    const rightStartX = peakX + triLaunchGap;
                    const rightStartY = peakY + triLandingDrop;
                    const rightSteps = 50;
                    for (let i = 0; i < rightSteps; i++) {
                        const t1 = i / rightSteps;
                        const t2 = (i + 1) / rightSteps;
                        const ease1 = Math.sin(t1 * Math.PI / 2);
                        const ease2 = Math.sin(t2 * Math.PI / 2);
                        this.createStaticLine(
                            { x: rightStartX + t1 * triBaseW, y: rightStartY + (p1.y - rightStartY) * ease1 },
                            { x: rightStartX + t2 * triBaseW, y: rightStartY + (p1.y - rightStartY) * ease2 }
                        );
                    }

                    // Update lastTerrainPoint to the bottom of the right side
                    const triEndX = rightStartX + triBaseW;
                    this.updateLastChunkEndSlope([new Phaser.Math.Vector2(triEndX - 20, p1.y), new Phaser.Math.Vector2(triEndX, p1.y)]);
                    this.lastTerrainPoint = { x: triEndX, y: p1.y };
                    splinesData.length = 0;
                } else if (parkourType === 4) {
                    // Parkour 4: HALF-PIPE BOWL
                    // Road dips steeply into a deep valley (gaining speed), flat bottom, then launches upward.
                    // It's like a skateboard half-pipe — the momentum from the descent throws you into the air!
                    const bowlDepth = 450;  // How deep the bowl goes below road
                    const bowlWidth = 1000; // Horizontal width of each curved side
                    const flatBottom = 300;  // Flat section at the bottom
                    const kickerExtra = 220; // The launch kicker overshoots the road level by this much
                    const stepPx = 12;       // Density of points for smooth curves

                    let bX = p1.x;

                    // Short flat approach
                    this.createStaticLine({ x: bX, y: p1.y }, { x: bX + 400, y: p1.y });
                    bX += 400;

                    // === Descent: smooth half-sine dip from road level to bowl depth ===
                    const descentSteps = Math.ceil(bowlWidth / stepPx);
                    let prevPt = { x: bX, y: p1.y };
                    for (let i = 1; i <= descentSteps; i++) {
                        const t = i / descentSteps;
                        // sin² easing: starts and ends at slope=0 for smooth joins
                        const dip = Math.pow(Math.sin(t * Math.PI / 2), 2) * bowlDepth;
                        const nextPt = { x: bX + t * bowlWidth, y: p1.y + dip };
                        this.createStaticLine(prevPt, nextPt);
                        prevPt = nextPt;
                    }
                    bX += bowlWidth;

                    // === Flat bottom ===
                    this.createStaticLine({ x: bX, y: p1.y + bowlDepth }, { x: bX + flatBottom, y: p1.y + bowlDepth });
                    bX += flatBottom;

                    // === Ascent: sin²(t*π/2) — smooth start AND smooth top, no sharp corner at launch ===
                    const ascentWidth = bowlWidth + 300;
                    const ascentSteps = Math.ceil(ascentWidth / stepPx);
                    prevPt = { x: bX, y: p1.y + bowlDepth };
                    const totalRise = bowlDepth + kickerExtra;
                    for (let i = 1; i <= ascentSteps; i++) {
                        const t = i / ascentSteps;
                        // sin²: slope=0 at bottom AND at top — ramp flattens into cliff, no sharp corner
                        const rise = Math.pow(Math.sin(t * Math.PI / 2), 2) * totalRise;
                        const nextPt = { x: bX + t * ascentWidth, y: p1.y + bowlDepth - rise };
                        this.createStaticLine(prevPt, nextPt);
                        prevPt = nextPt;
                    }
                    bX += ascentWidth;

                    // === Disconnected landing pad (far, at road level) ===
                    const landPadStart = bX + 500; // reduced air gap
                    this.createStaticLine({ x: landPadStart, y: p1.y + 80 }, { x: landPadStart + 1200, y: p1.y });

                    const bowlEndX = landPadStart + 1200;
                    this.updateLastChunkEndSlope([new Phaser.Math.Vector2(bowlEndX - 20, p1.y), new Phaser.Math.Vector2(bowlEndX, p1.y)]);
                    this.lastTerrainPoint = { x: bowlEndX, y: p1.y };
                    splinesData.length = 0;

                } else if (parkourType === 6) {
                    // Parkour 6: DOUBLE CAMEL BACK
                    // Two large humps side by side, each with a gap between them. Fast pace required.
                    const sp6 = 12;
                    const humpW = 900, humpH = 320, gapW = 200;
                    let hX = p1.x;

                    this.createStaticLine({ x: hX, y: p1.y }, { x: hX + 300, y: p1.y });
                    hX += 300;

                    const drawCamelHump = (startX: number) => {
                        const steps = Math.ceil(humpW / sp6);
                        let prev = { x: startX, y: p1.y };
                        for (let i = 1; i <= steps; i++) {
                            const t = i / steps;
                            const raw = Math.sin(t * Math.PI);
                            const y = p1.y - raw * raw * humpH; // sin²: smooth base join, no bumps
                            const next = { x: startX + t * humpW, y };
                            this.createStaticLine(prev, next);
                            prev = next;
                        }
                        return startX + humpW;
                    };

                    hX = drawCamelHump(hX);
                    this.createStaticLine({ x: hX, y: p1.y }, { x: hX + gapW, y: p1.y });
                    hX += gapW;
                    hX = drawCamelHump(hX);

                    this.createStaticLine({ x: hX, y: p1.y }, { x: hX + 400, y: p1.y });
                    hX += 400;

                    this.updateLastChunkEndSlope([new Phaser.Math.Vector2(hX - 20, p1.y), new Phaser.Math.Vector2(hX, p1.y)]);
                    this.lastTerrainPoint = { x: hX, y: p1.y };
                    splinesData.length = 0;

                } else if (parkourType === 8) {
                    // Parkour 8: S-WAVE VALLEY
                    // Road dips into a smooth valley then rises back up — one full sine wave.
                    const sp8 = 12;
                    const waveW = 3000, waveDepth = 280;
                    let wX = p1.x;

                    this.createStaticLine({ x: wX, y: p1.y }, { x: wX + 300, y: p1.y });
                    wX += 300;

                    const wSteps = Math.ceil(waveW / sp8);
                    let prevW = { x: wX, y: p1.y };
                    for (let i = 1; i <= wSteps; i++) {
                        const t = i / wSteps;
                        // sin²(t*π): slope=0 at t=0 and t=1, seamlessly joins flat road with no bumps
                        const raw = Math.sin(t * Math.PI);
                        const y = p1.y + raw * raw * waveDepth;
                        const nextW = { x: wX + t * waveW, y };
                        this.createStaticLine(prevW, nextW);
                        prevW = nextW;
                    }
                    wX += waveW;

                    this.createStaticLine({ x: wX, y: p1.y }, { x: wX + 300, y: p1.y });
                    wX += 300;

                    this.updateLastChunkEndSlope([new Phaser.Math.Vector2(wX - 20, p1.y), new Phaser.Math.Vector2(wX, p1.y)]);
                    this.lastTerrainPoint = { x: wX, y: p1.y };
                    splinesData.length = 0;


                } else if (parkourType === 10) {
                    // Parkour 10: MEGA DOME
                    // One enormous smooth parabolic hill, much larger than the mountain parkour.
                    const sp10 = 10;
                    const megaW = 3000, megaH = 700;
                    let mX10 = p1.x;
                    this.createStaticLine({ x: mX10, y: p1.y }, { x: mX10 + 400, y: p1.y });
                    mX10 += 400;
                    const ms = Math.ceil(megaW / sp10);
                    let prevM = { x: mX10, y: p1.y };
                    for (let i = 1; i <= ms; i++) {
                        const t = i / ms;
                        const raw = Math.sin(t * Math.PI);
                        const y = p1.y - raw * raw * megaH;
                        const nx = { x: mX10 + t * megaW, y };
                        this.createStaticLine(prevM, nx); prevM = nx;
                    }
                    mX10 += megaW;
                    this.createStaticLine({ x: mX10, y: p1.y }, { x: mX10 + 400, y: p1.y });
                    mX10 += 400;
                    this.updateLastChunkEndSlope([new Phaser.Math.Vector2(mX10 - 20, p1.y), new Phaser.Math.Vector2(mX10, p1.y)]);
                    this.lastTerrainPoint = { x: mX10, y: p1.y };
                    splinesData.length = 0;

                } else if (parkourType === 13) {
                    // Parkour 13: SKI JUMP
                    // Long flat descent → short sharp curved kicker → massive air
                    const sp13 = 10;
                    let jX = p1.x;
                    // Long downslope (1800px, -200px)
                    const dsW = 1800, dsH = 200;
                    const dsS = Math.ceil(dsW / sp13);
                    let prevJ = { x: jX, y: p1.y };
                    // SMOOTH ENTRY: dip starts softly using 1 - cos
                    for (let i = 1; i <= dsS; i++) {
                        const t = i / dsS;
                        const ease = 1 - Math.cos(t * Math.PI / 2);
                        const n = { x: jX + t * dsW, y: p1.y + ease * dsH };
                        this.createStaticLine(prevJ, n); prevJ = n;
                    }
                    jX += dsW;
                    // Kicker: sin²(t*π/2) — smooth base AND smooth top, no sharp corner at launch
                    const kW = 600, kTotal = dsH + 280;
                    const kS = Math.ceil(kW / sp13);
                    prevJ = { x: jX, y: p1.y + dsH };
                    for (let i = 1; i <= kS; i++) { const t = i / kS; const rise = Math.pow(Math.sin(t * Math.PI / 2), 2) * kTotal; const n = { x: jX + t * kW, y: p1.y + dsH - rise }; this.createStaticLine(prevJ, n); prevJ = n; }
                    jX += kW;
                    // Landing
                    const jLand = jX + 800;
                    this.createStaticLine({ x: jLand, y: p1.y + 60 }, { x: jLand + 1200, y: p1.y });
                    jX = jLand + 1200;
                    this.updateLastChunkEndSlope([new Phaser.Math.Vector2(jX - 20, p1.y), new Phaser.Math.Vector2(jX, p1.y)]);
                    this.lastTerrainPoint = { x: jX, y: p1.y };
                    splinesData.length = 0;

                } else if (parkourType === 14) {
                    // Parkour 14: TABLETOP
                    // Steep climb to wide flat plateau, then steep drop off
                    const sp14 = 10;
                    const climbW = 500, tableH = 350, tableW = 1200, dropW = 400;
                    let tbX = p1.x;
                    this.createStaticLine({ x: tbX, y: p1.y }, { x: tbX + 300, y: p1.y }); tbX += 300;
                    // Climb (S-Curve for smooth base AND smooth plateau connection)
                    const clS = Math.ceil(climbW / sp14);
                    let prevT = { x: tbX, y: p1.y };
                    for (let i = 1; i <= clS; i++) {
                        const t = i / clS;
                        const ease = (1 - Math.cos(t * Math.PI)) / 2;
                        const n = { x: tbX + t * climbW, y: p1.y - ease * tableH };
                        this.createStaticLine(prevT, n); prevT = n;
                    }
                    tbX += climbW;
                    // Flat top
                    this.createStaticLine({ x: tbX, y: p1.y - tableH }, { x: tbX + tableW, y: p1.y - tableH }); tbX += tableW;
                    // Drop-off (S-curve)
                    const drS = Math.ceil(dropW / sp14);
                    prevT = { x: tbX, y: p1.y - tableH };
                    for (let i = 1; i <= drS; i++) {
                        const t = i / drS;
                        const ease = (1 - Math.cos(t * Math.PI)) / 2;
                        const n = { x: tbX + t * dropW, y: p1.y - tableH + ease * tableH };
                        this.createStaticLine(prevT, n); prevT = n;
                    }
                    tbX += dropW;
                    this.createStaticLine({ x: tbX, y: p1.y }, { x: tbX + 400, y: p1.y }); tbX += 400;
                    this.updateLastChunkEndSlope([new Phaser.Math.Vector2(tbX - 20, p1.y), new Phaser.Math.Vector2(tbX, p1.y)]);
                    this.lastTerrainPoint = { x: tbX, y: p1.y };
                    splinesData.length = 0;

                } else if (parkourType === 15) {
                    // Parkour 15: DEEP CRATER
                    // Steep descent into a very deep bowl then steep climb out, no launch kicker.
                    const sp15 = 10;
                    const craterW = 1400, craterDepth = 380; // wider walls = gentler slope (~0.85 max)
                    let crX = p1.x;
                    this.createStaticLine({ x: crX, y: p1.y }, { x: crX + 400, y: p1.y }); crX += 400;
                    // Descent: S-Curve into deep drop so it joins flat bottom smoothly
                    const crS = Math.ceil(craterW / sp15);
                    let prevCr = { x: crX, y: p1.y };
                    for (let i = 1; i <= crS; i++) {
                        const t = i / crS;
                        const ease = (1 - Math.cos(t * Math.PI)) / 2;
                        const n = { x: crX + t * craterW, y: p1.y + ease * craterDepth };
                        this.createStaticLine(prevCr, n); prevCr = n;
                    }
                    crX += craterW;
                    // Flat bottom — wider for momentum recovery
                    this.createStaticLine({ x: crX, y: p1.y + craterDepth }, { x: crX + 400, y: p1.y + craterDepth }); crX += 400;
                    // Ascent: S-Curve out of deep drop safely to flat road
                    prevCr = { x: crX, y: p1.y + craterDepth };
                    for (let i = 1; i <= crS; i++) {
                        const t = i / crS;
                        const ease = (1 - Math.cos(t * Math.PI)) / 2;
                        const n = { x: crX + t * craterW, y: p1.y + craterDepth - ease * craterDepth };
                        this.createStaticLine(prevCr, n); prevCr = n;
                    }
                    crX += craterW;
                    this.createStaticLine({ x: crX, y: p1.y }, { x: crX + 400, y: p1.y }); crX += 400;
                    this.updateLastChunkEndSlope([new Phaser.Math.Vector2(crX - 20, p1.y), new Phaser.Math.Vector2(crX, p1.y)]);
                    this.lastTerrainPoint = { x: crX, y: p1.y };
                    splinesData.length = 0;


                } else if (parkourType === 17) {
                    // Parkour 17: VOLCANO CLIFF
                    // Very tall steep mountain peak — climb the volcano, launch off the crater edge.
                    const sp17 = 10;
                    const volW = 1400, volH = 900;
                    let vX = p1.x;
                    this.createStaticLine({ x: vX, y: p1.y }, { x: vX + 400, y: p1.y }); vX += 400;
                    // Ascent: S-curve (sin²) — tepede eğim sıfıra düşer, keskin köşe olmaz
                    const vS = Math.ceil(volW / sp17);
                    let prevV = { x: vX, y: p1.y };
                    for (let i = 1; i <= vS; i++) {
                        const t = i / vS;
                        // sin²(t*π/2): slope=0 at start AND at top — smooth flat connection at crater rim
                        const ease = Math.pow(Math.sin(t * Math.PI / 2), 2);
                        const y = p1.y - ease * volH;
                        const n = { x: vX + t * volW, y };
                        this.createStaticLine(prevV, n); prevV = n;
                    }
                    vX += volW;
                    // Flat crater rim — genişletildi, tepe yumuşak geçiş için yeterli alan
                    this.createStaticLine({ x: vX, y: p1.y - volH }, { x: vX + 350, y: p1.y - volH }); vX += 350;
                    // Cliff — terrain ends here
                    const vLand = vX + 500;
                    this.createStaticLine({ x: vLand, y: p1.y + 100 }, { x: vLand + 1400, y: p1.y });
                    vX = vLand + 1400;
                    this.updateLastChunkEndSlope([new Phaser.Math.Vector2(vX - 20, p1.y), new Phaser.Math.Vector2(vX, p1.y)]);
                    this.lastTerrainPoint = { x: vX, y: p1.y };
                    splinesData.length = 0;

                } else if (parkourType === 18) {
                    // Parkour 18: SPEED DIP
                    // Very quick sharp V-dip: fast drop, instant flat, fast climb, speed boost effect.
                    const sp18 = 10;
                    const dipW = 600, dipH = 220; // gentler slope (~1.15 max) + wider
                    let dX = p1.x;
                    this.createStaticLine({ x: dX, y: p1.y }, { x: dX + 600, y: p1.y }); dX += 600;
                    // Descent: SMOOTH ENTRY AND EXIT FIX (S-Curve)
                    const dS = Math.ceil(dipW / sp18);
                    let prevDp = { x: dX, y: p1.y };
                    for (let i = 1; i <= dS; i++) {
                        const t = i / dS;
                        const ease = (1 - Math.cos(t * Math.PI)) / 2;
                        const n = { x: dX + t * dipW, y: p1.y + ease * dipH };
                        this.createStaticLine(prevDp, n); prevDp = n;
                    }
                    dX += dipW;
                    this.createStaticLine({ x: dX, y: p1.y + dipH }, { x: dX + 300, y: p1.y + dipH }); dX += 300; // wider flat bottom
                    // Ascent: sin²(t*π/2) — smooth base AND smooth top, no sharp corner
                    prevDp = { x: dX, y: p1.y + dipH };
                    const asW = 500, asTotal = dipH + 200;
                    const asS = Math.ceil(asW / sp18);
                    for (let i = 1; i <= asS; i++) { const t = i / asS; const rise = Math.pow(Math.sin(t * Math.PI / 2), 2) * asTotal; const n = { x: dX + t * asW, y: p1.y + dipH - rise }; this.createStaticLine(prevDp, n); prevDp = n; }
                    dX += asW;
                    const dLand = dX + 450;
                    this.createStaticLine({ x: dLand, y: p1.y + 50 }, { x: dLand + 1000, y: p1.y });
                    dX = dLand + 1000;
                    this.createStaticLine({ x: dX, y: p1.y }, { x: dX + 300, y: p1.y }); dX += 300;
                    this.updateLastChunkEndSlope([new Phaser.Math.Vector2(dX - 20, p1.y), new Phaser.Math.Vector2(dX, p1.y)]);
                    this.lastTerrainPoint = { x: dX, y: p1.y };
                    splinesData.length = 0;

                } else {
                    // Parkour 2: 3 Smooth Mountains (Small, Medium, Large)
                    // Directly generate dense terrain points using sine curves.
                    // Each segment is ~15px wide so curves look perfectly smooth.
                    const stepSize = 15; // pixels per segment

                    // Helper: draw one smooth bell (sine-half-arc) directly into terrain.
                    // Connects flat ground -> peak -> flat ground with smooth sine easing.
                    const drawHill = (startX: number, width: number, height: number) => {
                        const steps = Math.ceil(width / stepSize);
                        let prevPt = { x: startX, y: p1.y };
                        for (let i = 1; i <= steps; i++) {
                            const t = i / steps; // 0 to 1
                            // sin² curve: slope is ZERO at both endpoints, so merges smoothly with flat road
                            // sin(t*π)   → slope = π at t=0, harsh join
                            // sin²(t*π)  → slope = 0 at t=0 and t=1, perfectly smooth
                            const raw = Math.sin(t * Math.PI);
                            const sineY = raw * raw; // sin²
                            const nextPt = {
                                x: startX + t * width,
                                y: p1.y - sineY * height
                            };
                            this.createStaticLine(prevPt, nextPt);
                            prevPt = nextPt;
                        }
                        // Return end X for chaining
                        return startX + width;
                    };

                    const drawFlat = (startX: number, width: number) => {
                        const endX = startX + width;
                        this.createStaticLine({ x: startX, y: p1.y }, { x: endX, y: p1.y });
                        return endX;
                    };

                    // Track the current X across all mountains so we can set lastTerrainPoint correctly
                    let mX = p1.x;
                    mX = drawFlat(mX, 400);                   // flat approach
                    mX = drawHill(mX, 700, 250);              // Small Mountain  (H=250, W=700)
                    mX = drawFlat(mX, 250);                   // gap
                    mX = drawHill(mX, 1050, 480);             // Medium Mountain (H=480, W=1050)
                    mX = drawFlat(mX, 350);                   // gap
                    mX = drawHill(mX, 1600, 780);             // Large Mountain  (H=780, W=1600)
                    mX = drawFlat(mX, 600);                   // flat exit

                    // We did NOT use splinesData for this parkour — update lastTerrainPoint directly
                    this.updateLastChunkEndSlope([new Phaser.Math.Vector2(mX - 20, p1.y), new Phaser.Math.Vector2(mX, p1.y)]);
                    this.lastTerrainPoint = { x: mX, y: p1.y };

                    // Skip the normal splinesData -> createStaticLine pass for this chunk
                    splinesData.length = 0;
                }

                this.parkourState = 'FLAT';
            }

            // Generate physics for all splines in this chunk
            let finalPoint = { ...p1 };
            let usedSplines = false;
            splinesData.forEach(splineDef => {
                let processedPoints = splineDef.points.map(pt => new Phaser.Math.Vector2(pt.x, pt.y));
                processedPoints = this.applyChunkEntryContinuity(processedPoints);
                if (!splineDef.bypassSlopeClamp) {
                    processedPoints = this.enforceDriveableControlPoints(processedPoints);
                }
                this.updateLastChunkEndSlope(processedPoints);

                const curve = new Phaser.Curves.Spline(processedPoints);
                const resolution = Math.floor(18 * splineDef.multiplier); // fewer segments = fewer seams = less wheel bounce
                let previousPoint = curve.getPoint(0);

                for (let i = 1; i <= resolution; i++) {
                    const t = i / resolution;
                    const currentPoint = curve.getPoint(t);
                    this.createStaticLine(previousPoint, currentPoint);
                    previousPoint = currentPoint;
                }
                finalPoint = previousPoint;
                usedSplines = true;

                // Spawn Gems
                const spawnRoll = Phaser.Math.Between(1, 100);

                if (spawnRoll <= 60) {
                    // 60% chance: Gems
                    const MatterLib = (Phaser.Physics.Matter as any).Matter;
                    const clusterSize = Phaser.Math.Between(4, 7);
                    const gemHeight = 45;

                    const tStart = 0.3 + Math.random() * 0.2;
                    const tEnd = tStart + 0.25;

                    for (let g = 0; g < clusterSize; g++) {
                        const t = tStart + (g / (clusterSize - 1)) * (tEnd - tStart);
                        const pt = curve.getPoint(Math.min(t, 0.95));
                        const gem = MatterLib.Bodies.rectangle(
                            pt.x,
                            pt.y - gemHeight,
                            18, 18,
                            { isStatic: true, isSensor: true, label: 'gem' }
                        );
                        this.gemGroup.push(gem);
                        this.matter.world.add(gem);
                    }
                } else if (spawnRoll <= 68) {
                    // 8% chance: Speed boost power-up
                    const MatterLib = (Phaser.Physics.Matter as any).Matter;
                    const pt = curve.getPoint(0.5);
                    const boost = MatterLib.Bodies.circle(
                        pt.x, pt.y - 62, 18,
                        { isStatic: true, isSensor: true, label: 'boost' }
                    );
                    this.boostGroup.push(boost);
                    this.matter.world.add(boost);
                }

            });

            // "First climb, then descend": climbing accumulates descent budget, descending consumes it.
            const chunkDeltaY = finalPoint.y - p1.y;
            if (chunkDeltaY < 0) {
                this.descentAllowance = Math.min(this.descentAllowance + (-chunkDeltaY), 1200);
            } else if (chunkDeltaY > 0) {
                this.descentAllowance = Math.max(0, this.descentAllowance - chunkDeltaY);
            }

            if (usedSplines) {
                finalPoint.y = Phaser.Math.Clamp(finalPoint.y, this.terrainMinY, this.terrainMaxY);
                this.lastTerrainPoint = finalPoint;
            }
        }
    }

    // Shuffle-bag for fair, non-repeating parkour selection.
    // Fills bag with all 9 parkour IDs, Fisher-Yates shuffles, pops one at a time.
    private drawNextParkour(): number {
        if (this.parkourBag.length === 0) {
            // Refill with all parkour IDs
            const ids = [2, 3, 4, 6, 8, 10, 13, 14, 15, 17, 18]; // 1 kaldırıldı (FLIGHT JUMP RAMP), 7 kaldırıldı (SPEED CLIFF), 12 kaldırıldı (TWIN PEAKS), 19 kaldırıldı (TRIPLE VALLEY)
            // Fisher-Yates shuffle
            for (let i = ids.length - 1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i + 1));
                [ids[i], ids[j]] = [ids[j], ids[i]];
            }
            this.parkourBag = ids;
        }
        return this.parkourBag.pop()!;
    }

    // Creates an overlapping beveled terrain segment for smoother wheel contact between seams.
    createStaticLine(p1: { x: number, y: number }, p2: { x: number, y: number }) {
        const thickness = 80;
        const overlap = 14;
        const MatterLib = (Phaser.Physics.Matter as any).Matter;

        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        const length = Math.max(1, Math.sqrt(dx * dx + dy * dy));
        const angle = Math.atan2(dy, dx);

        // Downward normal for the segment so we can push the rectangle center below the road surface.
        const nx = -dy / length;
        const ny = dx / length;

        const midX = (p1.x + p2.x) / 2 + nx * (thickness / 2);
        const midY = (p1.y + p2.y) / 2 + ny * (thickness / 2);

        const body = MatterLib.Bodies.rectangle(midX, midY, length + overlap, thickness, {
            isStatic: true,
            friction: 1.0,
            frictionStatic: 1.35,
            restitution: 0,
            chamfer: { radius: 22 },
            label: 'ground'
        });
        MatterLib.Body.setAngle(body, angle);
        (body as any).slop = 0.55;

        this.matter.world.add(body);

        const minX = Math.min(p1.x, p2.x);
        const maxX = Math.max(p1.x, p2.x);
        const minY = Math.min(p1.y, p2.y);
        const maxY = Math.max(p1.y, p2.y);

        this.terrainGroup.push({ body, length, thickness, isLine: true, p1, p2, minX, maxX, minY, maxY, angle });
    }

    applyChunkEntryContinuity(points: Phaser.Math.Vector2[]) {
        if (points.length < 2) return points;

        const p0 = points[0];
        const p1 = points[1];
        const dx = Math.max(1, p1.x - p0.x);

        // Continue from previous chunk tangent, but keep it bounded to avoid extreme snap.
        const expectedDy = Phaser.Math.Clamp(this.lastChunkEndSlope * dx, -120, 120);
        const blendedY = p0.y + expectedDy * 0.65 + (p1.y - p0.y) * 0.35;
        points[1] = new Phaser.Math.Vector2(p1.x, blendedY);

        return points;
    }

    enforceDriveableControlPoints(points: Phaser.Math.Vector2[]) {
        if (points.length < 2) return points;

        const maxSlope = 0.55; // ~29 degrees

        // Clamp each control segment slope so transitions stay drivable.
        for (let i = 1; i < points.length; i++) {
            const prev = points[i - 1];
            const cur = points[i];
            const dx = Math.max(1, cur.x - prev.x);
            const maxDy = dx * maxSlope;
            const dy = cur.y - prev.y;

            if (dy > maxDy) {
                points[i] = new Phaser.Math.Vector2(cur.x, prev.y + maxDy);
            } else if (dy < -maxDy) {
                points[i] = new Phaser.Math.Vector2(cur.x, prev.y - maxDy);
            }
        }

        // Light smoothing for abrupt direction flips.
        for (let i = 1; i < points.length - 1; i++) {
            const a = points[i - 1];
            const b = points[i];
            const c = points[i + 1];
            const s1 = (b.y - a.y) / Math.max(1, b.x - a.x);
            const s2 = (c.y - b.y) / Math.max(1, c.x - b.x);
            if (Math.sign(s1) !== Math.sign(s2) && Math.abs(s1 - s2) > 0.6) {
                points[i] = new Phaser.Math.Vector2(b.x, (a.y + b.y + c.y) / 3);
            }
        }

        // Keep points in world Y bounds.
        for (let i = 0; i < points.length; i++) {
            points[i] = new Phaser.Math.Vector2(points[i].x, Phaser.Math.Clamp(points[i].y, this.terrainMinY, this.terrainMaxY));
        }

        return points;
    }

    updateLastChunkEndSlope(points: Phaser.Math.Vector2[]) {
        if (points.length < 2) return;
        const a = points[points.length - 2];
        const b = points[points.length - 1];
        const dx = Math.max(1, b.x - a.x);
        const slope = (b.y - a.y) / dx;
        this.lastChunkEndSlope = Phaser.Math.Clamp(slope, -0.7, 0.7);
    }

    private findFirstTerrainIndexForX(x: number): number {
        let low = 0;
        let high = this.terrainGroup.length - 1;
        let result = this.terrainGroup.length;

        while (low <= high) {
            const mid = (low + high) >> 1;
            const terrain = this.terrainGroup[mid];
            const maxX = terrain?.maxX ?? Number.NEGATIVE_INFINITY;

            if (maxX >= x) {
                result = mid;
                high = mid - 1;
            } else {
                low = mid + 1;
            }
        }

        return result;
    }

    private collectVisibleTerrain(minX: number, maxX: number, minY: number, maxY: number): any[] {
        this.visibleTerrainBuffer.length = 0;

        const startIndex = this.findFirstTerrainIndexForX(minX);
        for (let i = startIndex; i < this.terrainGroup.length; i++) {
            const terrain = this.terrainGroup[i];
            if (!terrain?.isLine || !terrain.p1 || !terrain.p2) continue;
            if (terrain.minX > maxX) break;
            if (terrain.maxX < minX) continue;
            if (terrain.minY > maxY || terrain.maxY < minY) continue;

            this.visibleTerrainBuffer.push(terrain);
        }

        return this.visibleTerrainBuffer;
    }

    private getCameraViewBounds() {
        const cam = this.cameras.main;
        const zoom = cam.zoom;
        const width = this.scale.width / zoom;
        const height = this.scale.height / zoom;
        const offX = -(width - this.scale.width) / 2;
        const offY = -(height - this.scale.height) / 2;
        const left = cam.scrollX + offX;
        const top = cam.scrollY + offY;

        return {
            camX: cam.scrollX,
            camY: cam.scrollY,
            zoom,
            width,
            height,
            offX,
            offY,
            left,
            right: left + width,
            top,
            bottom: top + height,
        };
    }

    // Belirli bir x koordinatındaki terrain yüzeyini ve açısını döndürür.
    // Boşluk (gap) varsa null döndürür.
    private getTerrainSurfaceAt(x: number): { y: number, angle: number } | null {
        if (this.terrainGroup.length === 0) return null;

        const startIndex = this.findFirstTerrainIndexForX(x);
        if (startIndex >= this.terrainGroup.length) return null;

        let bestY = Number.POSITIVE_INFINITY;
        let firstHitIndex = -1;

        for (let i = startIndex; i < this.terrainGroup.length; i++) {
            const terrain = this.terrainGroup[i];
            if (!terrain?.isLine || !terrain.p1 || !terrain.p2) continue;
            if (terrain.minX > x) break;
            if (terrain.maxX < x) continue;

            const x1 = terrain.p1.x;
            const x2 = terrain.p2.x;
            const t = (x2 === x1) ? 0 : (x - x1) / (x2 - x1);
            const y = terrain.p1.y + t * (terrain.p2.y - terrain.p1.y);

            if (y < bestY) bestY = y;
            if (firstHitIndex === -1) firstHitIndex = i;
        }

        if (firstHitIndex === -1) return null;

        let totalWeight = 0;
        let sinSum = 0;
        let cosSum = 0;

        for (let i = firstHitIndex; i < this.terrainGroup.length; i++) {
            const terrain = this.terrainGroup[i];
            if (!terrain?.isLine || !terrain.p1 || !terrain.p2) continue;
            if (terrain.minX > x) break;
            if (terrain.maxX < x) continue;

            const x1 = terrain.p1.x;
            const x2 = terrain.p2.x;
            const t = (x2 === x1) ? 0 : (x - x1) / (x2 - x1);
            const y = terrain.p1.y + t * (terrain.p2.y - terrain.p1.y);
            if (y - bestY > 5) continue;

            const segLen = terrain.maxX - terrain.minX;
            const distFromEdge = Math.min(x - terrain.minX, terrain.maxX - x);
            const edgeBlend = segLen > 0 ? Math.min(distFromEdge / Math.min(segLen * 0.15, 20), 1) : 1;
            const weight = edgeBlend + 0.01;

            sinSum += Math.sin(terrain.angle) * weight;
            cosSum += Math.cos(terrain.angle) * weight;
            totalWeight += weight;
        }

        this.terrainSurfaceHintIndex = firstHitIndex;

        return {
            y: bestY,
            angle: totalWeight > 0 ? Math.atan2(sinSum / totalWeight, cosSum / totalWeight) : this.terrainGroup[firstHitIndex].angle,
        };
    }

    private rotateLocal(v: Phaser.Math.Vector2, angle: number): Phaser.Math.Vector2 {
        const c = Math.cos(angle);
        const s = Math.sin(angle);

        return new Phaser.Math.Vector2(
            v.x * c - v.y * s,
            v.x * s + v.y * c
        );
    }

    private getWheelWorldPositions(x = this.kinX, y = this.kinY, angle = this.kinAngle) {
        const back = this.rotateLocal(this.backWheelLocal, angle);
        const front = this.rotateLocal(this.frontWheelLocal, angle);

        return {
            back: {
                x: x + back.x,
                y: y + back.y,
            },
            front: {
                x: x + front.x,
                y: y + front.y,
            }
        };
    }

    private getSteepestUphillAngle(...angles: number[]): number {
        let steepest = 0;

        for (const angle of angles) {
            if (!Number.isFinite(angle)) continue;
            if (angle < steepest) steepest = angle;
        }

        return steepest;
    }

    private getIdealKinematicTarget(x: number, angle: number): number {
        const backWorld = this.rotateLocal(this.backWheelLocal, angle);
        const frontWorld = this.rotateLocal(this.frontWheelLocal, angle);

        const backX = x + backWorld.x;
        const frontX = x + frontWorld.x;

        const backSurf = this.getTerrainSurfaceAt(backX);
        const frontSurf = this.getTerrainSurfaceAt(frontX);

        if (!backSurf && !frontSurf) {
            const centerSurf = this.getTerrainSurfaceAt(x);
            return centerSurf ? centerSurf.y - this.wheelBottomFromCOM : this.kinY;
        }

        let kinYBack = Infinity;
        let kinYFront = Infinity;

        // Rampa üzerindeki bir tekerleğin Y eksenindeki dik mesafesi (merkezden zemine):
        // hipotenüs = Y_farkı, komşu = Y_dik, karşı = X_dik
        // Doğru formül: Y_farkı = r / cos(eğim_açısı)
        // Ancak cos(açı) 0'a yaklaşırsa sonsuza gider, bu yüzden clamp yapıyoruz.
        if (backSurf) {
            const cosAngle = Math.max(0.42, Math.cos(backSurf.angle));
            const verticalRadius = this.wheelRadius / cosAngle;
            kinYBack = backSurf.y - backWorld.y - verticalRadius;
        }

        if (frontSurf) {
            const cosAngle = Math.max(0.42, Math.cos(frontSurf.angle));
            const verticalRadius = this.wheelRadius / cosAngle;
            kinYFront = frontSurf.y - frontWorld.y - verticalRadius;
        }

        return Math.min(kinYBack, kinYFront);
    }

    private resolveGroundPenetration() {
        const wheels = this.getWheelWorldPositions();

        const backSurf = this.getTerrainSurfaceAt(wheels.back.x);
        const frontSurf = this.getTerrainSurfaceAt(wheels.front.x);

        let maxLift = 0;

        // Exact floor matches using proper trigonometric vertical distance
        if (backSurf) {
            const cosAngle = Math.max(0.42, Math.cos(backSurf.angle));
            const verticalRadius = this.wheelRadius / cosAngle;
            const backBottomY = wheels.back.y + verticalRadius;
            const penetration = backBottomY - backSurf.y;
            if (penetration > 0) {
                maxLift = Math.max(maxLift, penetration);
            }
        }

        if (frontSurf) {
            const cosAngle = Math.max(0.42, Math.cos(frontSurf.angle));
            const verticalRadius = this.wheelRadius / cosAngle;
            const frontBottomY = wheels.front.y + verticalRadius;
            const penetration = frontBottomY - frontSurf.y;
            if (penetration > 0) {
                maxLift = Math.max(maxLift, penetration);
            }
        }

        // Anında yüzeye çıkart, hiçbir yarım (0.5) sönümleme yapma. Gömülmeyi kesin engeller.
        if (maxLift > 0) {
            this.kinY -= maxLift;
        }
    }

    private syncKinematicFromBody(body: any, preserveVelX: boolean = false) {
        this.kinX = body.position.x;
        this.kinY = body.position.y;
        this.kinAngle = body.angle;
        if (!preserveVelX) this.kinVelX = body.velocity.x;
        this.kinVelY = body.velocity.y;
        this.kinAngularVel = body.angularVelocity;
    }

    private snapBodyToKinematic(body: any) {
        const MatterLib = (Phaser.Physics.Matter as any).Matter;
        body.ignoreGravity = true;
        MatterLib.Body.setPosition(body, { x: this.kinX, y: this.kinY });
        MatterLib.Body.setAngle(body, this.kinAngle);
        MatterLib.Body.setVelocity(body, { x: 0, y: 0 });
        MatterLib.Body.setAngularVelocity(body, 0);
    }

    private computeLaunchVelocity(speed: number, angle: number) {
        const fallbackSpeed = Math.max(speed, 0.5);
        const fallbackVx = Math.max(0, Math.cos(angle) * fallbackSpeed);
        const fallbackVy = Math.sin(angle) * fallbackSpeed;

        const surfaceVx = this.lastGroundVelX > 0.05 ? this.lastGroundVelX : fallbackVx;
        const surfaceVy = Math.abs(this.lastGroundVelX) > 0.05 || Math.abs(this.lastGroundVelY) > 0.05
            ? this.lastGroundVelY
            : fallbackVy;

        const maxUpwardCarry = fallbackSpeed * this.upwardLaunchCarry;
        const launchVy = Math.max(surfaceVy, -maxUpwardCarry);
        const launchVx = Math.max(0, surfaceVx);

        return { speed: Math.hypot(launchVx, launchVy), vx: launchVx, vy: launchVy };
    }

    private leaveGroundIntoAir(body: any) {
        const MatterLib = (Phaser.Physics.Matter as any).Matter;
        // Yüzey hızını koru ama yukarı yönlü launch bileşenini bastır.
        // Böylece araç aynı hız hissini taşır, fakat gereksiz uzun havada kalmaz.
        const launch = this.computeLaunchVelocity(this.kinVelX, this.kinAngle);
        const launchNormalX = Math.sin(this.kinAngle);
        const launchNormalY = -Math.cos(this.kinAngle);
        const detachedX = this.kinX + launchNormalX * this.airLaunchClearance;
        const detachedY = this.kinY + launchNormalY * this.airLaunchClearance;

        this.groundKinVelXAtLaunch = launch.vx;
        this.airLaunchLockMs = this.airLaunchLockDurationMs;

        this.kinOnGround = false;
        body.ignoreGravity = false;
        MatterLib.Body.setPosition(body, { x: detachedX, y: detachedY });
        MatterLib.Body.setAngle(body, this.kinAngle);
        MatterLib.Body.setVelocity(body, { x: launch.vx, y: launch.vy });
        MatterLib.Body.setAngularVelocity(body, this.kinAngularVel);
        this.kinX = detachedX;
        this.kinY = detachedY;
        this.kinVelX = launch.speed;
    }

    private spawnComboPopup(count: number, x: number, y: number) {
        // Renk: bgCurrentColor'dan parlak neon ton türet
        const bc = this.bgCurrentColor;
        const maxC = Math.max(bc.r, bc.g, bc.b, 1);
        const toHex = (v: number) => Math.min(255, v).toString(16).padStart(2, '0');
        const tr = Math.round(bc.r / maxC * 185 + 70);
        const tg = Math.round(bc.g / maxC * 185 + 70);
        const tb = Math.round(bc.b / maxC * 185 + 70);
        const textColor  = `#${toHex(tr)}${toHex(tg)}${toHex(tb)}`;
        const strokeColor = `#${toHex(Math.round(bc.r / maxC * 60))}${toHex(Math.round(bc.g / maxC * 60))}${toHex(Math.round(bc.b / maxC * 60))}`;

        const t = this.add.text(x, y, `+${count}`, {
            fontSize: '52px',
            fontFamily: 'Arial Black',
            color: textColor,
            stroke: strokeColor,
            strokeThickness: 6,
            resolution: window.devicePixelRatio,
        }).setOrigin(0.5).setDepth(90).setScale(0.2);

        // Phase 1: pop-in (scale up)
        this.tweens.add({
            targets: t,
            scaleX: 1.3,
            scaleY: 1.3,
            duration: 160,
            ease: 'Back.Out',
            onComplete: () => {
                // Phase 2: float up + fade out
                this.tweens.add({
                    targets: t,
                    y: y - 80,
                    scaleX: 0.85,
                    scaleY: 0.85,
                    alpha: 0,
                    duration: 780,
                    ease: 'Cubic.Out',
                    onComplete: () => t.destroy()
                });
            }
        });
    }

    private tryReattachFromAir(body: any): boolean {
        const centerSurf = this.getTerrainSurfaceAt(body.position.x);
        if (!centerSurf) return false;
        if (body.velocity.y < -0.2) return false;

        const backWheel = body.parts[2];
        const frontWheel = body.parts[3];
        if (!backWheel || !frontWheel) return false;

        const backX = backWheel.position.x;
        const frontX = frontWheel.position.x;

        const backSurf = this.getTerrainSurfaceAt(backX);
        const frontSurf = this.getTerrainSurfaceAt(frontX);
        if (!backSurf || !frontSurf) return false;

        const backBottomY = backWheel.position.y + (backWheel.circleRadius || 15);
        const frontBottomY = frontWheel.position.y + (frontWheel.circleRadius || 15);
        const backDelta = backBottomY - backSurf.y;
        const frontDelta = frontBottomY - frontSurf.y;

        const backOnTop  = backDelta  >= -this.landingContactAbove && backDelta  <= this.landingContactBelow;
        const frontOnTop = frontDelta >= -this.landingContactAbove && frontDelta <= this.landingContactBelow;
        // İki tekerde aynı anda zemine değmesi gerekir (her ikisi de temas bölgesinde olmalı).
        // Dönerek inen bir motorda tekerlekler arasındaki düşey fark 35-50px'e çıkabilir,
        // bu yüzden "her iki tekerlek temas bölgesi" için daha geniş ±50px tolerans kullanıyoruz.
        const dualContactAbove = 50; // tek tekerlek kontrolünden (28px) daha geniş
        const dualContactBelow = this.landingContactBelow;
        const backInDual  = backDelta  >= -dualContactAbove && backDelta  <= dualContactBelow;
        const frontInDual = frontDelta >= -dualContactAbove && frontDelta <= dualContactBelow;
        // Dik yokuşlarda (sin > 0.42, ~25°+) tek tekerlek temas yeterli;
        // düz/hafif eğimde her ikisi de temas bölgesinde olmalı.
        const isSteepTerrain = Math.abs(Math.sin(centerSurf.angle)) > 0.42;
        if (isSteepTerrain) {
            if (!backOnTop && !frontOnTop) return false;
        } else {
            if (!backInDual || !frontInDual) return false;
        }
        const centerDelta = body.position.y - centerSurf.y;
        const centerNearGround = centerDelta >= -(this.landingContactAbove + 40) && centerDelta <= (this.landingContactBelow + 40);
        if (!centerNearGround) return false;

        const landingAngle = centerSurf.angle;
        const signedTiltToRoad = Phaser.Math.Angle.Wrap(landingAngle - body.angle);
        const tiltFromRoad = Math.abs(signedTiltToRoad);
        const landingRotationDelta = this.wasAirborne ? Phaser.Math.Angle.Wrap(body.angle - this.lastAirAngle) : 0;
        const landedRotationAbs = Math.abs(this.airRotationAccumulator + landingRotationDelta);
        const normalSpeed = body.velocity.x * (-Math.sin(landingAngle)) + body.velocity.y * Math.cos(landingAngle);
        const landingImpact = Math.max(0, normalSpeed);
        const spinSpeed = Math.abs(body.angularVelocity);
        const steepRoad = Math.abs(Math.sin(landingAngle)) > 0.45;
        const rotatingTowardRoad =
            Math.abs(body.angularVelocity) > 0.02 &&
            Math.sign(signedTiltToRoad) === Math.sign(body.angularVelocity);
        const canStillSettleOnSlope =
            steepRoad &&
            landingImpact < this.maxLandingNormalSpeed * 0.45 &&
            rotatingTowardRoad;
        const isVeryTilted = tiltFromRoad > this.maxLandingTiltFromRoad;
        // Sadece zemine dik çarpma (normalSpeed) yeterince sertse VE açı büyükse ölüm
        // Spin hızı artık ölümü tetiklemiyor — yokuşa paralel inişte normalSpeed ≈ 0 olur
        const isTiltedAndHardImpact =
            tiltFromRoad > this.noCrashTiltFromRoad &&
            landingImpact > this.maxLandingNormalSpeed;

        // Dik inişte motor hâlâ yola doğru dönüyorsa hemen landing/crash kararı verme.
        // Matter fiziğine birkaç frame daha izin ver; böylece arka taraf doğal olarak yola oturabilir.
        if (isVeryTilted && canStillSettleOnSlope) {
            return false;
        }

        if (isVeryTilted || isTiltedAndHardImpact) {
            this.pendingFlips = 0; // Exploit: crash anında bekleyen flipleri sıfırla
            this.sparksEmitter.explode(50, body.position.x, body.position.y);
            this.audio.playCollision(1.2);
            this.handleGameOver();
            return true;
        }

        const tangentialSpeed = body.velocity.x * Math.cos(landingAngle) + body.velocity.y * Math.sin(landingAngle);
        const airSpeed = Math.hypot(body.velocity.x, body.velocity.y);

        this.kinX = body.position.x;
        // Physics Y: ideal yüksekliğe anında snap (launch detection için gerekli).
        // Görsel yumuşatma visualY lerp ile drawNeonGraphics'te ayrıca yapılır.
        this.kinY = this.getIdealKinematicTarget(body.position.x, landingAngle);

        // Zemin açısına otur; visual rotation zaten visualAngle lerp ile yumuşatılacak.
        this.kinAngle = landingAngle;

        // Penetration kontrolü ile son doğrulamayı yap
        this.resolveGroundPenetration();

        // Dik yokuşta sıfır hızla tutunup döngüye girmeyi engelle
        const uphillAtLanding = Math.max(0, -Math.sin(landingAngle));
        const minSpeedGuarantee = uphillAtLanding > 0.25 ? 2.0 : 0;
        const horizontalCarry = Math.max(0, body.velocity.x) * 0.92;
        const landingCarry = Math.max(0, tangentialSpeed, horizontalCarry);
        // Yerdeki hız artık önceki kinematic hızdan değil, havadaki gerçek hızdan türetilir.
        // Böylece iyi bir iniş hız taşır; fakat iniş anında yapay bir ekstra ivme eklenmez.
        const landingSpeedCap = Math.max(
            this.maxGroundSpeed + Math.max(0, Math.sin(landingAngle)) * 5,
            Math.min(this.boostMaxSpeed + 4, airSpeed)
        );
        this.kinVelX = Phaser.Math.Clamp(Math.max(landingCarry, minSpeedGuarantee), 0, landingSpeedCap);
        this.kinVelY = 0;
        this.kinAngularVel = 0;
        this.kinOnGround = true;
        this.snapBodyToKinematic(body);
        // Feature 11: landing sound tone — wider range by impact
        this.audio.playLand(Math.min(1.5, 0.3 + landingImpact / Math.max(1, this.maxLandingNormalSpeed) * 1.2));

        // Feature 5: hard landing screen shake + haptic
        if (landingImpact > 3.0) {
            const shakeStr = Phaser.Math.Clamp((landingImpact - 3.0) / 6.0, 0, 1) * 0.009;
            this.cameras.main.shake(180, shakeStr);
            if (typeof (window as any).triggerHaptic === 'function') (window as any).triggerHaptic('heavy');
        } else {
            if (typeof (window as any).triggerHaptic === 'function') (window as any).triggerHaptic('light');
        }

        // Feature 2: set combo window on landing
        this.comboWindowMs = 3000;

        // --- Combo flush: iniş anında biriken flipleri puana çevir ---
        if (this.pendingFlips > 0) {
            const combo = this.pendingFlips;
            this.flipCount += combo * 10;
            this.kinVelX = Math.min(this.boostMaxSpeed, this.kinVelX + combo * 0.50);
            this.audio.playGem();
            if (typeof (window as any).triggerHaptic === 'function') (window as any).triggerHaptic('success');
            // Landing particle effect: count ve speed combo'ya göre ölçeklenir
            const particleCount = Phaser.Math.Clamp(5 + combo * 7, 5, 40);
            const speedBoost = Math.min(combo, 5) * 28; // max +140 at combo=5
            const em = this.sparksEmitter as any;
            const savedSpeed = em.speed;
            em.speed = { min: 60 + speedBoost, max: 220 + speedBoost };
            this.sparksEmitter.explode(particleCount, body.position.x, body.position.y - 20);
            em.speed = savedSpeed;
            this.spawnComboPopup(combo * 10, body.position.x, body.position.y - 55);
            this.pendingFlips = 0;
        } else if (this.flipCount === 0 && landedRotationAbs >= Math.PI) {
            const firstHalfFlipScore = 5;
            this.flipCount += firstHalfFlipScore;
            this.kinVelX = Math.min(this.boostMaxSpeed, this.kinVelX + 0.45);
            this.audio.playGem();
            if (typeof (window as any).triggerHaptic === 'function') (window as any).triggerHaptic('success');
            this.sparksEmitter.explode(10, body.position.x, body.position.y - 20);
            this.spawnComboPopup(firstHalfFlipScore, body.position.x, body.position.y - 55);
        }

        return true;
    }

    drawNeonGraphics() {
        this.graphics.clear();

        // === DRAW RIDER-STYLE PARALLAX BACKGROUND ===
        this.bgGraphics.clear();

        const view = this.getCameraViewBounds();
        const camX = view.camX;
        const camY = view.camY;
        const W = view.width;
        const H = view.height;
        const offX = view.offX;
        const offY = view.offY;
        const viewLeft = view.left;
        const viewRight = view.right;
        const viewTop = view.top;
        const viewBottom = view.bottom;
        const worldLeft = viewLeft - 400;
        const worldRight = viewRight + 400;
        const worldTop = viewTop - 300;
        const worldBottom = viewBottom + 1800;
        // Horizon sits at 65% down the screen
        const horizonY = H * 0.65;

        // --- LAYER 0: Gradient sky (dynamic color) ---
        // makeBgColor: base rengi belirtilen brightness + hue shift ile hex'e çevirir
        const makeBgColor = (
            base: { r: number, g: number, b: number },
            brightness: number,
            hr: number, hg: number, hb: number  // hafif hue shift çarpanları
        ): number => {
            const r = Math.min(255, Math.round(base.r * brightness * hr));
            const g = Math.min(255, Math.round(base.g * brightness * hg));
            const b = Math.min(255, Math.round(base.b * brightness * hb));
            return (r << 16) | (g << 8) | b;
        };
        const bc = this.bgCurrentColor;

        const skySteps = this.scale.width <= 768 ? 4 : 8; // Mobilede 4 strip yeterli
        for (let i = 0; i < skySteps; i++) {
            const t = i / skySteps;
            // Gökyüzü: tepeden ufka doğru koyudan açığa, hafif soğuk/mavi hue
            const brightness = 0.07 + t * 0.22;
            const color = makeBgColor(bc, brightness, 0.88, 0.95, 1.18);
            const stripH = horizonY / skySteps;
            this.bgGraphics.fillStyle(color, 1);
            this.bgGraphics.fillRect(offX, offY + i * stripH, W, stripH + 1);
        }

        // Deep solid void below the road horizon (dark fill)
        this.bgGraphics.fillStyle(makeBgColor(bc, 0.11, 1.0, 1.0, 1.0), 1);
        this.bgGraphics.fillRect(offX, offY + horizonY, W, H - horizonY + H);

        // --- Parallax smoothing: kamera X'ini lerp ile takip et ---
        // Büyük fark varsa snap (ilk frame / teleport), küçük farklarda yumuşat
        const camDiff = camX - this.bgSmoothedCamX;
        this.bgSmoothedCamX += Math.abs(camDiff) > 1200 ? camDiff : camDiff * 0.10;
        const sX = this.bgSmoothedCamX; // smoothed cam X — tüm layer hesaplarında kullan

        // Ortak polygon çizim yardımcısı (horizon-anchored, baseOffset destekli)
        const drawLayer = (
            items: { x: number, h: number, w: number, baseOffset: number, points: { nx: number, ny: number }[] }[],
            speed: number, color: number, alpha: number
        ) => {
            const scroll = ((sX * speed % this.bgMountainsSpan) + this.bgMountainsSpan) % this.bgMountainsSpan;
            const startX = offX - scroll;
            this.bgGraphics.fillStyle(color, alpha);
            for (let i = 0; i < 2; i++) {
                const chunkX = startX + i * this.bgMountainsSpan;
                for (const m of items) {
                    const sx = chunkX + m.x;
                    if (sx > offX - m.w && sx < offX + W) {
                        const baseY = offY + horizonY + m.baseOffset;
                        const maxH = m.h * H;
                        this.bgGraphics.beginPath();
                        m.points.forEach((pt, idx) => {
                            const px = sx + pt.nx * m.w;
                            const py = baseY - pt.ny * maxH;
                            if (idx === 0) this.bgGraphics.moveTo(px, py);
                            else this.bgGraphics.lineTo(px, py);
                        });
                        this.bgGraphics.closePath();
                        this.bgGraphics.fillPath();
                    }
                }
            }
        };

        // Mountains are drawn on this.graphics (depth=10) AFTER terrain fill so they
        // appear above the solid ground fill but below the neon road line.
        // drawLayer is kept for reference but mountains are now drawn via drawLayerWorld below.



        // --- Draw Player (Compound Body) ---
        // Matter.js shifts internal parts relative to a computed Center of Mass. 
        // Hardcoded graphics offsets will visually detach from the physical hitboxes.
        // The only robust way is to query the exact absolute world coordinates of each physical part.
        const parts = this.player.body.parts;
        // parts[0] is the bounding hull for the whole compound body. We skip it.
        // parts[1] is the chassis rectangle.
        // parts[2] and parts[3] are the wheel circles.

        // --- Draw Player as motorcycle sprite ---
        if (parts[1]) {
            const targetX = parts[1].position.x;
            const targetY = parts[1].position.y - 19;

            // visualY: sprite Y'sini fizik Y'sinden bağımsız lerp'le.
            // Asimetrik hız: sprite YUKARI gitmeli ise (zemine girme riski) hızlı snap,
            // AŞAĞI yerleşmeli ise (iniş sonrası settle) yavaş smooth.
            // Phaser'da Y aşağı yönde artar:
            //   targetY < visualY → sprite yukarı çıkmalı → hızlı (teker zeminden çıksın)
            //   targetY > visualY → sprite aşağı inecek → yavaş (iniş smooth gözüksün)
            if (!this.visualInitialized) {
                this.visualY = targetY;
                this.visualInitialized = true;
            } else {
                const movingUp = targetY < this.visualY;
                const yRate = movingUp
                    ? (this.kinOnGround ? 0.90 : 0.95)   // yukarı: hızlı (zemine girmesin)
                    : (this.kinOnGround ? 0.38 : 0.95);  // aşağı: zemindeyse yavaş settle, havada hızlı
                const yLerp = 1 - Math.pow(1 - yRate, this.currentDt);
                this.visualY += (targetY - this.visualY) * yLerp;
            }

            this.motorcycleSprite.setPosition(targetX, this.visualY);

            // visualAngle: rotasyonu lerp'le, ani açı snap'lerini gizle.
            const targetRot = this.player.rotation;
            const diff = Phaser.Math.Angle.Wrap(targetRot - this.visualAngle);
            const rotLerp = 1 - Math.pow(1 - (this.kinOnGround ? 0.45 : 0.88), this.currentDt);
            this.visualAngle += diff * rotLerp;
            this.motorcycleSprite.setRotation(this.visualAngle);
        }

        // --- Ghost clone trail ---
        // Hız oranı: 0.55'in altında ghost yok, üstünde kademeli beliriyor
        const ghostSpeedRatio = Phaser.Math.Clamp((this.kinVelX / this.maxGroundSpeed - 0.28) / 0.52, 0, 1);
        if (!this.isGameOver) {
            const nowMs = this.time.now;
            if (nowMs - this.lastGhostSampleMs >= this.GHOST_SAMPLE_MS) {
                this.lastGhostSampleMs = nowMs;
                this.ghostHistory.unshift({
                    x: this.motorcycleSprite.x,
                    y: this.motorcycleSprite.y,
                    angle: this.motorcycleSprite.rotation
                });
                if (this.ghostHistory.length > this.GHOST_COUNT) this.ghostHistory.pop();
            }
        }
        for (let i = 0; i < this.ghostPool.length; i++) {
            const ghost = this.ghostPool[i];
            if (i < this.ghostHistory.length && ghostSpeedRatio > 0) {
                const snap = this.ghostHistory[i];
                // i=0 en yeni (en az şeffaf), i=GHOST_COUNT-1 en eski (tam şeffaf)
                const t = (i + 1) / (this.GHOST_COUNT + 1);
                ghost.setPosition(snap.x, snap.y);
                ghost.setRotation(snap.angle);
                ghost.setAlpha((1 - t) * 0.34 * ghostSpeedRatio);
                ghost.setVisible(true);
            } else {
                ghost.setVisible(false);
            }
        }



        // --- Draw Terrain Lines ---
        // --- Ground fill below road: follows terrain shape, fills downward ---
        const groundDepth = 1500; // Increased depth to securely hide everything below road like the black void in screenshot
        this.graphics.fillStyle(makeBgColor(bc, 0.11, 1.0, 1.0, 1.0), 1); // bgCurrentColor ile eşleşsin
        const visibleTerrain = this.collectVisibleTerrain(worldLeft, worldRight, worldTop - 800, worldBottom);

        visibleTerrain.forEach(terrain => {
            if (!terrain.isLine || !terrain.p1 || !terrain.p2) return;
            const p1 = terrain.p1;
            const p2 = terrain.p2;

            this.graphics.beginPath();
            this.graphics.moveTo(p1.x, p1.y);                       // road surface left
            this.graphics.lineTo(p2.x, p2.y);                       // road surface right
            this.graphics.lineTo(p2.x, p2.y + groundDepth);         // below right
            this.graphics.lineTo(p1.x, p1.y + groundDepth);         // below left
            this.graphics.closePath();
            this.graphics.fillPath();
        });

        // --- Parallax Mountains (drawn after terrain fill so they appear above the ground fill) ---
        // Uses world-space coordinates: camX/camY offset added so graphics (scrollFactor=1) aligns correctly.
        const drawLayerWorld = (
            items: { x: number, h: number, w: number, baseOffset: number, points: { nx: number, ny: number }[] }[],
            speed: number, color: number, alpha: number
        ) => {
            const scroll = ((sX * speed % this.bgMountainsSpan) + this.bgMountainsSpan) % this.bgMountainsSpan;
            const startX = (camX + offX) - scroll;
            const baseOffY = camY + offY;
            this.graphics.fillStyle(color, alpha);
            for (let i = 0; i < 2; i++) {
                const chunkX = startX + i * this.bgMountainsSpan;
                for (const m of items) {
                    const sx = chunkX + m.x;
                    if (sx > (camX + offX) - m.w && sx < (camX + offX) + W) {
                        const baseY = baseOffY + horizonY + m.baseOffset;
                        const maxH = m.h * H;
                        this.graphics.beginPath();
                        m.points.forEach((pt, idx) => {
                            const px = sx + pt.nx * m.w;
                            const py = baseY - pt.ny * maxH;
                            if (idx === 0) this.graphics.moveTo(px, py);
                            else this.graphics.lineTo(px, py);
                        });
                        this.graphics.closePath();
                        this.graphics.fillPath();
                    }
                }
            }
        };
        // FAR: her zaman çizilir
        drawLayerWorld(this.bgMountains, 0.06, makeBgColor(bc, 0.30, 0.82, 0.96, 1.22), 0.32);
        // MID + NEAR: mobilede atlanır — hızlı geçişte fark edilmez, ama draw call'ları yarıya indirir
        if (this.scale.width > 768) {
            drawLayerWorld(this.bgMidLayer,  0.15, makeBgColor(bc, 0.50, 1.00, 1.00, 1.00), 0.52);
            drawLayerWorld(this.bgNearLayer, 0.30, makeBgColor(bc, 0.70, 1.16, 1.04, 0.88), 0.76);
        }

        // --- LAYER 4: Bottom Parallax Rocks (Foreground to the void fill, drawn in this.graphics) ---
        const rockSpeed = this.rockParallaxSpeed; // Keep speed shared with recycling logic
        const screenBottom = camY + offY + H; // world-space screen bottom (accounts for camera Y)
        const chunkW = this.rockPatternWidth;
        const rockCamX = camX * rockSpeed;
        const rockCullLeft = worldLeft - 320;
        const rockCullRight = worldRight + 640;

        // Keep a wider rolling buffer ahead of the camera so foreground crystals never pop in late at high speed.
        let leftMost = this.rockPatterns[0];
        let rightMost = this.rockPatterns[0];
        for (let i = 1; i < this.rockPatterns.length; i++) {
            const pattern = this.rockPatterns[i];
            if (pattern.xOffset < leftMost.xOffset) leftMost = pattern;
            if (pattern.xOffset > rightMost.xOffset) rightMost = pattern;
        }
        if (leftMost && rightMost && leftMost.xOffset + chunkW < rockCamX - chunkW * 0.35) {
            leftMost.xOffset = rightMost.xOffset + chunkW;
            leftMost = this.rockPatterns[0];
            rightMost = this.rockPatterns[0];
            for (let i = 1; i < this.rockPatterns.length; i++) {
                const pattern = this.rockPatterns[i];
                if (pattern.xOffset < leftMost.xOffset) leftMost = pattern;
                if (pattern.xOffset > rightMost.xOffset) rightMost = pattern;
            }
        }

        // Backward camera safety.
        if (leftMost && rightMost && rightMost.xOffset > rockCamX + W + chunkW * 0.5) {
            rightMost.xOffset = leftMost.xOffset - chunkW;
        }

        this.rockPatterns.forEach(pattern => {
            const patternWorldX = pattern.xOffset + camX * (1 - rockSpeed) + offX;

            pattern.rocks.forEach(r => {
                const sx = patternWorldX + r.x;
                // World-space culling around current camera viewport.
                if (sx > rockCullRight || sx + r.w < rockCullLeft) return;

                const maxPeakRange = r.h * H;
                // Rock rengi bgCurrentColor ile senkronize — brightness 1.8 (en öndeki layer)
                // Hafif sıcak hue shift: NEAR dağlarından (soğuk) ayrışır, arka planla uyumlu
                const rawRockColor = makeBgColor(bc, 1.8, 1.08, 1.02, 0.90);
                const baseRgb = Phaser.Display.Color.IntegerToRGB(rawRockColor);

                r.polys.forEach(poly => {
                    // Calculate facet color based on offset multiplier
                    const rf = Math.min(255, Math.floor(baseRgb.r * poly.colorOffset));
                    const gf = Math.min(255, Math.floor(baseRgb.g * poly.colorOffset));
                    const bf = Math.min(255, Math.floor(baseRgb.b * poly.colorOffset));
                    const facetColor = Phaser.Display.Color.GetColor(rf, gf, bf);

                    this.graphics.fillStyle(facetColor, 1);
                    this.graphics.beginPath();

                    poly.points.forEach((pt, index) => {
                        const px = sx + pt.nx * r.w;
                        const py = screenBottom - pt.ny * maxPeakRange;
                        if (index === 0) this.graphics.moveTo(px, py);
                        else this.graphics.lineTo(px, py);
                    });

                    this.graphics.closePath();
                    this.graphics.fillPath();
                });
            });
        });

        const drawContinuousPath = () => {
            this.graphics.beginPath();
            let lastPoint: { x: number, y: number } | null = null;

            visibleTerrain.forEach(terrain => {
                if (!terrain.isLine || !terrain.p1 || !terrain.p2) return;

                if (!lastPoint || Phaser.Math.Distance.BetweenPoints(lastPoint as any, terrain.p1) > 5) {
                    this.graphics.moveTo(terrain.p1.x, terrain.p1.y);
                }

                this.graphics.lineTo(terrain.p2.x, terrain.p2.y);
                lastPoint = terrain.p2;
            });
            this.graphics.strokePath();
        };

        // Neon glow: soft outer bloom + bright tight core
        // Mobilede 30px dış bloom pass'ı atlanır (neredeyse görünmez, ama 1/3 çizim maliyeti)
        const roadNeon = 0xd1007a; // purplish red
        if (this.scale.width > 768) {
            this.graphics.lineStyle(30, roadNeon, 0.12); // wide soft glow (masaüstü only)
            drawContinuousPath();
        }
        this.graphics.lineStyle(14, roadNeon, 0.7);   // mid bloom
        drawContinuousPath();
        this.graphics.lineStyle(6, 0xffffff, 1);      // bright white core
        drawContinuousPath();

        // --- Draw Gems (solid filled diamond, no spin) ---
        this.gemGroup.forEach(gem => {
            if (gem.isCollected) return;

            const gx = gem.position.x;
            const gy = gem.position.y;
            if (gx < viewLeft - 80 || gx > viewRight + 80 || gy < viewTop - 80 || gy > viewBottom + 80) return;
            const s = 15; // half-size of diamond (larger, more visible)

            // Filled diamond shape
            this.graphics.fillStyle(0xff00ff, 1);
            this.graphics.beginPath();
            this.graphics.moveTo(gx, gy - s);       // top
            this.graphics.lineTo(gx + s, gy);       // right
            this.graphics.lineTo(gx, gy + s);       // bottom
            this.graphics.lineTo(gx - s, gy);       // left
            this.graphics.closePath();
            this.graphics.fillPath();

            // Bright white outline — full diamond (top→right→bottom→left)
            this.graphics.lineStyle(1.5, 0xffffff, 0.9);
            this.graphics.beginPath();
            this.graphics.moveTo(gx, gy - s);
            this.graphics.lineTo(gx + s, gy);
            this.graphics.lineTo(gx, gy + s);
            this.graphics.lineTo(gx - s, gy);
            this.graphics.closePath();
            this.graphics.strokePath();
        });
    }

    update(time: number, delta: number) {

        // Normalize to 60 fps units. Cap at 4 (= 15 fps) so a slow frame never
        // causes the bike to jump too far forward — below 15 fps the
        // simulation slows down gracefully instead of teleporting.
        const dt = Phaser.Math.Clamp(delta / 16.6667, 0, 4);
        this.currentDt = dt;

        // --- Background color transition ---
        if (this.bgColorLerpT < 1) {
            this.bgColorLerpT = Math.min(1, this.bgColorLerpT + delta / this.bgColorLerpDur);
        }
        {
            const t = this.bgColorLerpT;
            const eased = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t; // easeInOut
            this.bgCurrentColor.r = this.bgStartColor.r + (this.bgTargetColor.r - this.bgStartColor.r) * eased;
            this.bgCurrentColor.g = this.bgStartColor.g + (this.bgTargetColor.g - this.bgStartColor.g) * eased;
            this.bgCurrentColor.b = this.bgStartColor.b + (this.bgTargetColor.b - this.bgStartColor.b) * eased;
        }
        if (this.kinX > this.bgNextColorChangeX && this.bgColorLerpT >= 1) {
            const available = [0, 1, 2, 3].filter(i => !this.bgColorHistory.includes(i));
            const nextIdx = available[Math.floor(Math.random() * available.length)];
            this.bgColorHistory = [this.bgColorHistory[1], nextIdx];
            this.bgStartColor = { ...this.bgCurrentColor };
            this.bgTargetColor = { ...this.bgPalette[nextIdx] };
            this.bgColorLerpT = 0;
            this.bgColorLerpDur = 1500 + Math.random() * 1500;
            this.bgNextColorChangeX = this.kinX + 3500 + Math.random() * 4500;
        }

        // --- Input ---
        this.isAccelerating = this.input.activePointer.isDown || !!(this.spaceKey && this.spaceKey.isDown);
        if (this.tutorialPromptActive) {
            this.isAccelerating = false;
            this.audio.updateEngine({
                speed: 0,
                accelerating: false,
                grounded: this.kinOnGround,
                active: false
            });
            this.drawNeonGraphics();
            this.drawSpeedLines();
            this.updateDynamicCamera(this.kinX, this.kinY);
            return;
        }

        // --- Kinematic Motor Mekaniği ---
        if (!this.isGameOver) {
            const MatterLib = (Phaser.Physics.Matter as any).Matter;
            const b = this.player.body as any;

            if (this.kinOnGround) {
                const prevKinX = this.kinX;
                const prevKinY = this.kinY;
                // Mevcut eğimi al — ivme ve frenlemeyi etkiler
                const preSurf = this.getTerrainSurfaceAt(this.kinX);
                const slopeAngle = preSurf ? preSurf.angle : 0;
                // sin < 0 = tırmanış, sin > 0 = iniş
                const climbProbeDistance = Math.max(18, Math.abs(this.frontWheelLocal.x) * 0.55);
                const climbProbeSurf = this.getTerrainSurfaceAt(this.kinX + climbProbeDistance);
                const uphillDriveAngle = this.getSteepestUphillAngle(
                    slopeAngle,
                    climbProbeSurf ? climbProbeSurf.angle : 0
                );
                const uphillFactor = Math.max(0, -Math.sin(uphillDriveAngle));   // 0..1
                const downhillFactor = Math.max(0, Math.sin(slopeAngle));  // 0..1
                const uphillNorm = Phaser.Math.Clamp((uphillFactor - 0.14) / 0.58, 0, 1);
                const climbAssistActive = this.isAccelerating && uphillFactor > 0.14;

                if (this.isAccelerating) {
                    // Her yerde tutarlı ivme — engebeli/düz ayrımı yok
                    const lowSpeedBoost = Math.max(0, 1 - this.kinVelX / 11) * 0.030;
                    const accelRate = 0.034 + lowSpeedBoost + (downhillFactor * 0.034) - (uphillFactor * 0.006);
                    this.kinVelX += accelRate * dt;
                    // Dik yokuşta gazla daima minimum ilerleme garantisi (takılma engeli)
                    if (climbAssistActive) {
                        const minClimbSpeed = Phaser.Math.Linear(this.minGroundCruiseSpeed + 0.9, 6.1, uphillNorm);
                        this.kinVelX = Math.max(this.kinVelX, minClimbSpeed);
                    }
                } else {
                    // Gaza basılmıyorsa çok hafif sürtünme — hız kaybı minimumda tutulur.
                    this.kinVelX *= Math.pow(this.kinVelX > 9 ? 0.996 : 0.992, dt);
                    this.kinVelX += ((downhillFactor * 0.085) - (uphillFactor * 0.045)) * dt;
                }

                // Hız limiti: her yerde aynı tavan, iniş bonusu korunur
                const currentLimit = this.maxGroundSpeed + (downhillFactor * 5);
                if (this.kinVelX > currentLimit && this.isAccelerating) {
                    const capLerp = 1 - Math.pow(1 - 0.04, dt);
                    this.kinVelX = Phaser.Math.Linear(this.kinVelX, currentLimit, capLerp);
                }

                this.kinVelX = Math.max(0, this.kinVelX);

                // Dikey rampalarda bile çok hafif bir x ilerlemesi garanti edilir.
                const driveAngle = climbAssistActive ? uphillDriveAngle : this.kinAngle;
                const minDriveCos = climbAssistActive ? Phaser.Math.Linear(0.62, 0.82, uphillNorm) : 0.35;
                const cosA = Math.max(minDriveCos, Math.cos(driveAngle));
                const minClimbAdvance = climbAssistActive ? Phaser.Math.Linear(1.6, 2.8, uphillNorm) * dt : 0;

                // Kaydedilecek eski konum
                const oldY = this.kinY;

                this.kinX += Math.max(cosA * this.kinVelX * dt, minClimbAdvance);

                const centerSurf = this.getTerrainSurfaceAt(this.kinX);
                if (centerSurf) {
                    const frontProbeDistance = Math.max(22, Math.abs(this.frontWheelLocal.x) * 0.7);
                    const frontProbeSurf = this.getTerrainSurfaceAt(this.kinX + frontProbeDistance);
                    // slopeAngle (geride kalan açı) dahil edilmez — tepe noktasında sol yokuşun
                    // geri dönük açısı false "hâlâ tırmanıştayız" sinyali üretiyor ve launch'u engelliyor.
                    // Sadece mevcut konum + ilerisi bakılır.
                    const steepUphillAngle = this.getSteepestUphillAngle(
                        centerSurf.angle,
                        frontProbeSurf ? frontProbeSurf.angle : 0
                    );
                    // Tekerleklerin tabanına dayalı kusursuz Y pozisyonu
                    const groundTargetY = this.getIdealKinematicTarget(this.kinX, centerSurf.angle);

                    // Olası bir uçuş senaryosunda yola devam edilip edilmeyeceğini öngörüyoruz
                    // Terrain açısını kullan (kinAngle değil) — kinAngle lag'i dik tırmanışta false launch yaratıyordu.
                    // Burada render dt değil sabit fizik adımı kullanılır; aksi halde
                    // yüksek FPS'te geç, düşük FPS'te erken launch tetiklenip yatay hız değişiyordu.
                    const launchStepDt = this.fixedPhysicsStepDt;
                    const expectedVy = Math.sin(centerSurf.angle) * this.kinVelX;
                    const projectedFlightY = oldY + expectedVy * launchStepDt;

                    // Rampa Tepe Noktası (Crest) Tespiti:
                    // Terrain açısı farkını kullan (bike açısı değil) — tırmanış sırasında false crest önler
                    // centerSurf.angle > -0.08: terrain hâlâ belirgin şekilde yukan bakıyorsa crest değildir
                    const terrainAngleDelta = Phaser.Math.Angle.Wrap(centerSurf.angle - slopeAngle);
                    const isCrestingHill = terrainAngleDelta > 0.13 && this.kinVelX > 9 && centerSurf.angle > -0.08;
                    // Keskin üçgen tepe: çok büyük açı değişimi — düşük hızda da havalanır.
                    // kinVelX > 9 şartı olmadan, hız sıfıra düşmüş olsa bile tepe noktasında launch tetiklenir.
                    const isSharpPeak = terrainAngleDelta > 0.50 && centerSurf.angle > -0.08 && this.kinVelX > 1.5;

                    // Yere saplanmamak için tekerlek hedef noktası kontrolü
                    // Dik inişte terrain açısını (slopeAngle) kullanarak fazladan tolerans ekle — böylece
                    // bike'ın kendi açısı (kinAngle) gecikmeli kalsa bile dik geçişlerde havaya kalkmaz.
                    const terrainDropAllowance = Math.max(0, Math.sin(slopeAngle)) * this.kinVelX * 0.65;
                    const launchGap = 4 + Math.max(0, (this.kinVelX - 10) * 0.35) + terrainDropAllowance;
                    const climbSnapAllowance = climbAssistActive
                        ? Phaser.Math.Linear(56, 132, uphillNorm) + Math.max(0, 7 - this.kinVelX) * 5
                        : 56;
                    const shouldStickToSteepClimb =
                        climbAssistActive &&
                        steepUphillAngle < -0.08 &&
                        groundTargetY <= oldY + climbSnapAllowance;

                    // Dik tırmanış guard: yokuşa girerken yanlış air-launch önle.
                    // Terrain dik yukarı bakıyorsa (sin < -0.25 ≈ 14°+) asla launch tetikleme —
                    // tepe tespiti (isCrestingHill) zaten doğru noktada fırlatır.
                    const isOnSteepUphill = steepUphillAngle < -0.12;

                    // Eğer yer fiziksel menzilden (+launchGap) aşağıda kalıyorsa veya yokuş ucundan fırlıyorsak...
                    if (!shouldStickToSteepClimb && !isOnSteepUphill && ((groundTargetY > projectedFlightY + launchGap && this.kinVelX > 7) || isCrestingHill || isSharpPeak)) {
                        if (dt > 0) {
                            this.lastGroundVelX = (this.kinX - prevKinX) / dt;
                            this.lastGroundVelY = (groundTargetY - prevKinY) / dt;
                        }
                        const launchPreview = this.computeLaunchVelocity(this.kinVelX, this.kinAngle);

                        // Zıplama (hop) hatasını engellemek için arabanın Y eksenini doğal uçuş yörüngesinde (beklenen) konumlandır.
                        // Önceki hatamız kinY'yi tam olarak 'oldY'de dondurmaktı, bu da yukarı uçarken 1 kareliğine aracı dümdüz yatayda sıkıştırıyordu.
                        this.kinY = oldY + launchPreview.vy * launchStepDt;

                        // Uçuş sırasında momentum otomatik olarak leaveGroundIntoAir içindeki kinAngle'dan alınır.

                        // Yokuş ucundan fırlıyorsak, burnu aniden aşağı eğmesini engellemek için çok hafif yukarı denge.
                        if (isCrestingHill || isSharpPeak) this.kinAngularVel = -0.05;

                        this.leaveGroundIntoAir(b);
                        this.syncKinematicFromBody(b);
                    } else {
                        // Zemin Takibi: Y fizik konumu anında snap — görsel yumuşatma visualY ile yapılır.
                        this.kinY = groundTargetY;

                        // Sadece açıyı yumuşat (Lerp) ki araba tekliyormuş gibi gözükmesin. Y yüksekliği kesin kalır.
                        const speedRatio = Math.min(this.kinVelX / this.maxGroundSpeed, 1);
                        const angLerp = 0.25 + speedRatio * 0.30 + (climbAssistActive ? 0.28 : 0); // Önceden 0.40+0.45 — daha smooth sürüş
                        const angLerpDt = 1 - Math.pow(1 - angLerp, dt);
                        const angleDiff = Phaser.Math.Angle.Wrap(centerSurf.angle - this.kinAngle);
                        this.kinAngle += angleDiff * angLerpDt;
                        if (climbAssistActive && centerSurf.angle < -0.12) {
                            const climbSnapLerp = Phaser.Math.Linear(0.45, 0.72, uphillNorm);
                            const climbSnapLerpDt = 1 - Math.pow(1 - climbSnapLerp, dt);
                            this.kinAngle = Phaser.Math.Linear(this.kinAngle, centerSurf.angle, climbSnapLerpDt);
                        }

                        // Son bir güvenlik olarak açılandırmadan ötürü tekerlek zemine giriyorsa kesin düzelt.
                        this.resolveGroundPenetration();

                        this.kinVelY = 0;
                        this.kinAngularVel = 0;
                        if (dt > 0) {
                            this.lastGroundVelX = (this.kinX - prevKinX) / dt;
                            this.lastGroundVelY = (this.kinY - prevKinY) / dt;
                        }
                        this.snapBodyToKinematic(b);
                    }
                } else {
                    this.leaveGroundIntoAir(b);
                    this.syncKinematicFromBody(b);
                }
            } else {
                // Havada tamamen Matter fizik çalışır.
                if (b.ignoreGravity) b.ignoreGravity = false;
                this.airLaunchLockMs = Math.max(0, this.airLaunchLockMs - delta);

                // --- Fix 1: Collision angular velocity spike dampening ---
                // Köşeye çarpınca oluşan ani yüksek spin'i hemen kıs (lerp yetemez)
                const maxAirSpin = 1.8;
                if (Math.abs(b.angularVelocity) > maxAirSpin) {
                    MatterLib.Body.setAngularVelocity(b, Math.sign(b.angularVelocity) * maxAirSpin);
                }

                if (this.airLaunchLockMs > 0) {
                    MatterLib.Body.setVelocity(b, { x: this.groundKinVelXAtLaunch, y: b.velocity.y });
                } else {
                    // Launch sonrasında solver/temas kaynaklı sahte hız artışı kalmasın.
                    if (b.velocity.x > this.groundKinVelXAtLaunch) {
                        MatterLib.Body.setVelocity(b, { x: this.groundKinVelXAtLaunch, y: b.velocity.y });
                    }

                    // Motor daima sağa ilerler — dik duvara çarpma impulsu geriye harekete yol açmamalı.
                    if (b.velocity.x < 0) {
                        MatterLib.Body.setVelocity(b, { x: 0, y: b.velocity.y });
                    }
                }

                // Dik yokuş kenarına sıkışma kurtarma:
                // Az havada kalmış, x hızı yok, aşağı düşüyorsa ve terrain yakınsa → erken iniş dene.
                if (this.airTime > this.rescueAirMinMs && this.airTime < this.rescueAirMaxMs && b.velocity.x < 1.5 && b.velocity.y > 0 && !this.isGameOver) {
                    const rescueSurf = this.getTerrainSurfaceAt(b.position.x);
                    if (rescueSurf) {
                        const distToSurface = rescueSurf.y - b.position.y;
                        if (distToSurface > -35 && distToSurface < 65) {
                            if (this.tryReattachFromAir(b)) {
                                if (this.isGameOver) return;
                            }
                        }
                    }
                }

                if (this.isAccelerating) {
                    const airSpeedNorm = Phaser.Math.Clamp(Math.abs(b.velocity.x) / this.maxGroundSpeed, 0, 1.2);
                    const targetSpin = Phaser.Math.Linear(this.airSpinSpeed * 0.7, this.airSpinSpeed * 1.7, airSpeedNorm);
                    const airSpinLerpDt = 1 - Math.pow(1 - (this.airSpinLerp + airSpeedNorm * 0.05), dt);
                    const nextSpin = Phaser.Math.Linear(b.angularVelocity, targetSpin, airSpinLerpDt);
                    MatterLib.Body.setAngularVelocity(b, nextSpin);
                } else {
                    MatterLib.Body.setAngularVelocity(b, b.angularVelocity * Math.pow(this.airSpinDamping, dt));
                    MatterLib.Body.setVelocity(b, { x: b.velocity.x * Math.pow(this.airDrag, dt), y: b.velocity.y });
                }

                this.syncKinematicFromBody(b);

                // --- Fix 3: Stuck-in-wall detector ---
                // Havada çok uzun süre kaldıysa ve ilerleme yoksa (köşeye sıkışma) → game over
                if (this.airTime > this.stuckAirMs && Math.abs(b.velocity.x) < 1.0 && !this.isGameOver) {
                    this.pendingFlips = 0;
                    this.handleGameOver();
                    return;
                }

                // Sadece üstten ve iki teker düzgün bastığında tekrar yapış.
                if (this.tryReattachFromAir(b)) {
                    if (this.isGameOver) return;
                }
            }
        }

        // Grounded state güncelle
        this.isGrounded = this.kinOnGround;
        this.airTime = this.kinOnGround ? 0 : this.airTime + delta;
        this.audio.updateEngine({
            speed: this.kinVelX,
            accelerating: this.isAccelerating,
            grounded: this.kinOnGround,
            active: !this.isGameOver
        });

        // --- Flip Tracking ---
        if (!this.isGameOver) {
            const airborne = !this.kinOnGround;
            if (airborne && !this.wasAirborne) {
                this.airRotationAccumulator = 0;
                this.lastAirAngle = this.kinAngle;
            }
            if (airborne) {
                const delta = Phaser.Math.Angle.Wrap(this.kinAngle - this.lastAirAngle);
                this.airRotationAccumulator += delta;
                this.lastAirAngle = this.kinAngle;

                // Takla atıldığı anda (havadayken) sayacı birikt — puan iniş anında verilir
                const midAirFlips = Math.floor(Math.abs(this.airRotationAccumulator) / (Math.PI * 2));
                if (midAirFlips > 0) {
                    this.pendingFlips += midAirFlips;
                    this.audio.playFlip(); // Anlık flip sesi (feel için)
                    // Kazanılan takla açısını sıfırlayıp kalanı koru
                    this.airRotationAccumulator -= Math.sign(this.airRotationAccumulator) * midAirFlips * (Math.PI * 2);
                }
            }
            if (!airborne && this.wasAirborne) {
                // Yere indik
                this.airRotationAccumulator = 0;
                this.lastAirAngle = this.kinAngle;
            }
            this.wasAirborne = airborne;
        }

        // --- UI Updates ---
        if (!this.isGameOver) {
            // Feature 1: distance score (1pt per 80px)
            this.distanceScore = Math.floor(Math.max(0, this.kinX - 200) / 80);

            // Feature 3: speed bonus — accumulates when riding fast on ground
            const speedNormU = this.kinVelX / this.maxGroundSpeed;
            if (this.kinOnGround && speedNormU > 0.78) {
                this.speedBonusScore += (speedNormU - 0.78) * delta * 0.004;
            }

            // Feature 2: combo window — counts down while on ground, clears pending chain
            if (this.kinOnGround && this.comboWindowMs > 0) {
                this.comboWindowMs -= delta;
                if (this.comboWindowMs <= 0) this.comboWindowMs = 0;
            }

            const currentScore = this.flipCount + this.collectedGems + this.distanceScore + Math.floor(this.speedBonusScore);
            if (currentScore !== this.displayedScore) {
                this.displayedScore = currentScore;
                this.scoreText.setText(`${currentScore}`);
            }

            // Feature 9: distance counter
            const distM = Math.floor(Math.max(0, this.kinX - 200) / 10);
            if (distM !== this.displayedDistance) {
                this.displayedDistance = distM;
                this.distanceText.setText(`${distM}m`);
            }

            // Speed label — arc merkezinde ekran-uzayı
            const isMobileU = this.scale.width <= 768;
            const rU = isMobileU ? 32 : 45;
            const arcCX = this.scale.width / 2;
            const arcCY = this.scale.height - rU - (isMobileU ? 20 : 30);
            const speedKmh = Math.round(this.kinVelX * 10);
            if (this.hudLayoutWidth !== this.scale.width || this.hudLayoutHeight !== this.scale.height) {
                this.hudLayoutWidth = this.scale.width;
                this.hudLayoutHeight = this.scale.height;
                this.speedLabel.setPosition(arcCX, arcCY);
            }
            if (speedKmh !== this.displayedSpeedKmh) {
                this.displayedSpeedKmh = speedKmh;
                this.speedLabel.setText(`${speedKmh}`);
            }

            // Feature 7: speedometer
            this.drawSpeedometer();
            this.drawBoostBar();
        }

        this.updateTutorialFlow();

        // Visuals
        this.drawNeonGraphics();
        this.drawBoostItems();
        this.drawSpeedLines();

        // --- Follow Camera ---
        this.updateDynamicCamera(this.kinX, this.kinY);

        // --- Endless Terrain ---
        if (this.mode !== "tutorial") {
            const lookaheadDist = 1800 + Math.max(0, (this.kinVelX - 10) * 60);
            const genCooldown = Math.max(20, 60 - this.kinVelX * 1.5);
            if (this.kinX > this.lastTerrainPoint.x - lookaheadDist && (time - this.lastTerrainGenTime) > genCooldown) {
                this.generateTerrain(700);
                this.lastTerrainGenTime = time;
            }
        }

        // Uzakta kalan terrain temizle — mobilede 600 segment yeterli (arka terrain görünmez)
        const maxTerrainSegments = this.scale.width <= 768 ? 600 : 2200;
        while (this.terrainGroup.length > maxTerrainSegments) {
            const oldTerrain = this.terrainGroup.shift();
            if (oldTerrain) this.matter.world.remove(oldTerrain.body);
        }

        // --- Gem Toplama + Cleanup ---
        const cleanupDistance = this.kinX - 2500;
        for (let i = this.gemGroup.length - 1; i >= 0; i--) {
            const gem = this.gemGroup[i];
            if (!gem.isCollected) {
                const dx = gem.position.x - this.kinX;
                const dy = gem.position.y - this.kinY;
                if (Math.hypot(dx, dy) < 35) {
                    gem.isCollected = true;
                    this.collectedGems += 5;
                    this.audio.playGem();
                    if (typeof (window as any).triggerHaptic === 'function') (window as any).triggerHaptic('medium');
                }
            }
            if (gem.isCollected || gem.position.x < cleanupDistance) {
                this.matter.world.remove(gem);
                this.gemGroup.splice(i, 1);
            }
        }

        // --- Hız Güçlendirme Toplama + Cleanup ---
        for (let i = this.boostGroup.length - 1; i >= 0; i--) {
            const boost = this.boostGroup[i];
            if (!boost.isCollected) {
                const dx = boost.position.x - this.kinX;
                const dy = boost.position.y - this.kinY;
                if (Math.hypot(dx, dy) < 48) {
                    boost.isCollected = true;
                    this.boostActiveMs = this.boostDuration;
                    this.kinVelX = Math.min(this.kinVelX + 4, this.boostMaxSpeed);
                    this.cameras.main.flash(140, 255, 180, 0, true);
                    this.spawnBoostPopup(boost.position.x, boost.position.y - 55);
                    if (typeof (window as any).triggerHaptic === 'function') (window as any).triggerHaptic('heavy');
                }
            }
            if (boost.isCollected || boost.position.x < this.kinX - 2500) {
                this.matter.world.remove(boost);
                this.boostGroup.splice(i, 1);
            }
        }

        // --- Boost timer ---
        if (this.boostActiveMs > 0) {
            this.boostActiveMs = Math.max(0, this.boostActiveMs - delta);
            // Boost süresince hafif itki uygula
            if (this.kinOnGround && this.isAccelerating) {
                this.kinVelX = Math.min(this.kinVelX + 0.06 * dt, this.boostMaxSpeed);
            }
        }

        // --- Düşme ölümü ---
        if (this.kinY > this.fallDeathY && !this.isGameOver) {
            this.handleGameOver();
        }
    }

    handleGameOver() {
        if (this.isGameOver) return;
        this.isGameOver = true;
        this.audio.playCrash();
        this.audio.stopEngine();
        if (typeof (window as any).triggerHaptic === 'function') (window as any).triggerHaptic('error');

        // Kamera sarsıntısı + beyaz flash
        this.cameras.main.shake(380, 0.016);
        this.cameras.main.flash(250, 255, 255, 255, true);

        // Oyuncu konumunda tek genişleyen halka
        const uiCam = this.cameras.cameras[1] as Phaser.Cameras.Scene2D.Camera | undefined;
        const rg = this.add.graphics({ x: this.kinX, y: this.kinY }).setDepth(50);
        rg.lineStyle(3, 0xffffff, 0.9);
        rg.strokeCircle(0, 0, 24);
        uiCam?.ignore(rg);
        this.tweens.add({ targets: rg, scaleX: 18, scaleY: 18, alpha: 0, duration: 800, ease: 'Expo.Out', onComplete: () => rg.destroy() });

        this.matter.world.pause();

        const W = this.scale.width;
        const H = this.scale.height;
        const cx = W / 2, cy = H / 2;
        const finalScore = this.flipCount + this.collectedGems + this.distanceScore + Math.floor(this.speedBonusScore);

        // Score submission — platform handles leaderboard
        if (this.mode !== "tutorial" && typeof (window as any).submitScore === 'function') {
            (window as any).submitScore(finalScore);
        }

        // Feature 4: extra crash rings
        for (let ring = 0; ring < 3; ring++) {
            const rg2 = this.add.graphics({ x: this.kinX, y: this.kinY }).setDepth(51);
            rg2.lineStyle(2, ring === 0 ? 0xffffff : ring === 1 ? 0xff44aa : 0x00eeff, 0.7);
            rg2.strokeCircle(0, 0, 12 + ring * 10);
            uiCam?.ignore(rg2);
            this.tweens.add({ targets: rg2, scaleX: 14 + ring * 4, scaleY: 14 + ring * 4, alpha: 0, duration: 600 + ring * 200, ease: 'Expo.Out', delay: ring * 100, onComplete: () => rg2.destroy() });
        }

        // Ana kamerayı kararalt — built-in fade, kesinlikle çalışır
        this.cameras.main.fade(1100, 0, 0, 8);

        // Yazılar — uiCamera'da gösterilir (main.ignore ile)
        const titleTxt = this.add.text(cx, cy - 52, 'GAME OVER', {
            fontFamily: 'Orbitron, Arial Black, sans-serif',
            fontStyle: 'bold',
            fontSize: '36px',
            color: '#ffffff',
            shadow: { offsetX: 0, offsetY: 0, color: '#ffffff', blur: 14, fill: false },
            resolution: window.devicePixelRatio
        }).setOrigin(0.5).setScrollFactor(0).setDepth(200).setAlpha(0);

        const scoreLbl = this.add.text(cx, cy + 6, 'S C O R E', {
            fontFamily: 'Orbitron, Arial, sans-serif',
            fontSize: '11px',
            color: 'rgba(255,255,255,0.5)',
            resolution: window.devicePixelRatio
        }).setOrigin(0.5).setScrollFactor(0).setDepth(200).setAlpha(0);

        const scoreNum = this.add.text(cx, cy + 65, `${finalScore}`, {
            fontFamily: 'Orbitron, Arial Black, sans-serif',
            fontStyle: 'bold',
            fontSize: '78px',
            color: '#ffffff',
            shadow: { offsetX: 0, offsetY: 0, color: '#ffffff', blur: 18, fill: false },
            resolution: window.devicePixelRatio
        }).setOrigin(0.5).setScrollFactor(0).setDepth(200).setAlpha(0);

        // Score submitted — no local best label needed (platform handles leaderboard)
        const pbLabel = this.add.text(cx, cy - 98, '', {
            fontFamily: 'Orbitron, Arial, sans-serif',
            fontSize: '13px',
            color: 'rgba(255,255,255,0)',
            resolution: window.devicePixelRatio
        }).setOrigin(0.5).setScrollFactor(0).setDepth(200).setAlpha(0);

        this.cameras.main.ignore([titleTxt, scoreLbl, scoreNum, pbLabel]);

        // Kamera yeterince karardıktan sonra yazılar belirir
        this.time.delayedCall(650, () => {
            titleTxt.setY(cy - 72);
            this.tweens.add({ targets: titleTxt, alpha: 1, y: cy - 52, duration: 380, ease: 'Power3.Out' });
            this.tweens.add({ targets: scoreLbl, alpha: 1, duration: 280, ease: 'Power2', delay: 140 });
            this.tweens.add({ targets: scoreNum, alpha: 1, duration: 350, ease: 'Power2', delay: 200 });
            this.tweens.add({ targets: pbLabel, alpha: 1, duration: 300, ease: 'Power2', delay: 80 });
        });

        // Menüye geçmeden önce yazılar söner + DOM overlay siyaha çeker
        this.time.delayedCall(2100, () => {
            this.tweens.add({ targets: [titleTxt, scoreLbl, scoreNum, pbLabel], alpha: 0, duration: 300, ease: 'Power2' });
            // DOM overlay siyaha geçer — hem canvas hem DOM'u örter
            const fd = document.getElementById('scene-fade');
            if (fd) { fd.classList.remove('fade-out'); fd.classList.add('fade-in'); }
        });

        this.time.delayedCall(2600, () => {
            this.scene.start("Menu", { isGameOver: true, score: finalScore });
        });
    }



    private spawnBoostPopup(x: number, y: number) {
        const t = this.add.text(x, y, '// BOOST!', {
            fontSize: '38px',
            fontFamily: 'Orbitron, Arial Black, sans-serif',
            fontStyle: 'bold',
            color: '#ffee22',
            stroke: '#aa6600',
            strokeThickness: 5,
            resolution: window.devicePixelRatio,
        }).setOrigin(0.5).setDepth(92).setScale(0.15);

        this.tweens.add({
            targets: t, scaleX: 1.2, scaleY: 1.2, duration: 180, ease: 'Back.Out',
            onComplete: () => {
                this.tweens.add({
                    targets: t, y: y - 90, scaleX: 0.8, scaleY: 0.8, alpha: 0,
                    duration: 900, ease: 'Cubic.Out', onComplete: () => t.destroy()
                });
            }
        });
    }

    private drawBoostItems() {
        const t = this.time.now;
        const g = this.graphics;
        const view = this.getCameraViewBounds();
        const left = view.left - 100;
        const right = view.right + 100;
        const top = view.top - 100;
        const bottom = view.bottom + 100;

        for (const boost of this.boostGroup) {
            if (boost.isCollected) continue;

            const bx = boost.position.x;
            const by = boost.position.y;
            if (bx < left || bx > right || by < top || by > bottom) continue;

            const pulse = 0.5 + 0.5 * Math.sin(t * 0.005);

            // Dış hale (glow ring)
            g.fillStyle(0xffcc00, 0.08 + pulse * 0.07);
            g.fillCircle(bx, by, 22);

            // Orta halka
            g.lineStyle(2, 0xffcc00, 0.6 + pulse * 0.3);
            g.strokeCircle(bx, by, 13);

            // İç dolu daire
            g.fillStyle(0xffee55, 0.85 + pulse * 0.15);
            g.fillCircle(bx, by, 7);
        }
    }

    private drawBoostBar() {
        const g = this.speedometerGfx; // aynı UI graphics objesini paylaş
        if (this.boostActiveMs <= 0) return;

        const W = this.scale.width;
        const H = this.scale.height;
        const isMobileB = W <= 768;
        const rB = isMobileB ? 32 : 45;
        const arcBottomY = H - (isMobileB ? 20 : 30);   // cy - r = arc'ın en üst noktası yaklaşık
        const barW = 100;
        const barH = 5;
        const bx = W / 2 - barW / 2;
        const by = arcBottomY - rB * 2 - 14;             // arc'ın üstünde
        const ratio = this.boostActiveMs / this.boostDuration;
        const t = this.time.now;
        const pulse = 0.7 + 0.3 * Math.sin(t * 0.012);

        // Background
        g.fillStyle(0x111111, 0.55);
        g.fillRoundedRect(bx - 2, by - 2, barW + 4, barH + 4, 4);

        // Fill
        g.fillStyle(0xffcc00, pulse);
        g.fillRoundedRect(bx, by, barW * ratio, barH, 3);

        // Border
        g.lineStyle(1, 0xffee22, 0.6);
        g.strokeRoundedRect(bx - 2, by - 2, barW + 4, barH + 4, 4);
    }

    drawSpeedometer() {
        const g = this.speedometerGfx;
        g.clear();
        if (this.isGameOver) return;

        const W = this.scale.width;
        const H = this.scale.height;
        const isMobile = W <= 768;
        const r = isMobile ? 32 : 45;
        const cx = W / 2;
        const cy = H - r - (isMobile ? 20 : 30);
        const startAngle = Math.PI * 0.75;
        const endAngle = Math.PI * 2.25;
        const speedRatio = Phaser.Math.Clamp(this.kinVelX / this.maxGroundSpeed, 0, 1);

        // Track arc
        g.lineStyle(isMobile ? 4 : 5, 0x222244, 0.7);
        g.beginPath();
        g.arc(cx, cy, r, startAngle, endAngle, false);
        g.strokePath();

        // Fill arc
        if (speedRatio > 0) {
            const fillAngle = startAngle + (endAngle - startAngle) * speedRatio;
            const arcColor = speedRatio > 0.8 ? 0xff44aa : speedRatio > 0.5 ? 0x00eeff : 0x5588ff;
            g.lineStyle(isMobile ? 4 : 5, arcColor, 0.9);
            g.beginPath();
            g.arc(cx, cy, r, startAngle, fillAngle, false);
            g.strokePath();
        }

        // Speed value text (drawn via existing text would need another object; draw dot instead)
        const dotAngle = startAngle + (endAngle - startAngle) * speedRatio;
        const dotX = cx + Math.cos(dotAngle) * r;
        const dotY = cy + Math.sin(dotAngle) * r;
        const dotColor = speedRatio > 0.8 ? 0xff44aa : 0x00eeff;
        g.fillStyle(dotColor, 1);
        g.fillCircle(dotX, dotY, isMobile ? 3 : 4);

        // Glow dot
        g.fillStyle(dotColor, 0.25);
        g.fillCircle(dotX, dotY, isMobile ? 6 : 8);
    }

    drawSpeedLines() {
        this.speedLinesGfx.clear();
        const speedRatio = Phaser.Math.Clamp(this.kinVelX / this.maxGroundSpeed, 0, 1);
        if (speedRatio < 0.28 || this.isGameOver) return;

        const alpha = Phaser.Math.Clamp((speedRatio - 0.28) / 0.72, 0, 1);
        const W = this.scale.width;
        const H = this.scale.height;
        const t = this.time.now;
        const lineCount = Math.round(6 + alpha * (this.scale.width <= 768 ? 8 : 16)); // Mobilede yarıya indirildi

        for (let i = 0; i < lineCount; i++) {
            const seed = i * 137.508;
            const baseY = H * (0.08 + (seed % 1000) / 1000 * 0.84);
            const period = 300 + (seed % 400);
            const progress = ((t * (0.5 + speedRatio * 0.8) + seed * 50) % period) / period;
            const x = W * 0.72 - W * 0.78 * progress;
            const maxLen = (40 + (seed % 120)) * (0.4 + alpha * 0.8);
            const lineAlpha = alpha * (0.10 + (seed % 100) / 100 * 0.16);
            const w = i % 4 === 0 ? 1.5 : 0.8;
            const color = i % 3 === 0 ? 0x00eeff : i % 3 === 1 ? 0xffffff : 0xff66ff;

            this.speedLinesGfx.lineStyle(w, color, lineAlpha);
            this.speedLinesGfx.beginPath();
            this.speedLinesGfx.moveTo(x, baseY);
            this.speedLinesGfx.lineTo(x - maxLen, baseY);
            this.speedLinesGfx.strokePath();
        }

        // Ekran kenarı vignette — yüksek hızda hafif koyulaşma
        if (alpha > 0.4) {
            const vigAlpha = (alpha - 0.4) / 0.6 * 0.22;
            this.speedLinesGfx.fillGradientStyle(0x000000, 0x000000, 0x000000, 0x000000, vigAlpha, 0, vigAlpha, 0);
            this.speedLinesGfx.fillRect(0, 0, W * 0.18, H);
            this.speedLinesGfx.fillGradientStyle(0x000000, 0x000000, 0x000000, 0x000000, 0, vigAlpha, 0, vigAlpha);
            this.speedLinesGfx.fillRect(W * 0.82, 0, W * 0.18, H);
        }
    }

    updateDynamicCamera(playerX: number, playerY: number) {
        const climbAmount = Phaser.Math.Clamp((this.cameraBaseY - playerY) / this.cameraHeightRange, 0, 1);
        const cam = this.cameras.main;
        const downBias = Phaser.Math.Linear(0, this.cameraHighAltitudeDownOffset, climbAmount);

        // Hıza göre zoom out — yüksek hızda daha geniş alan görünür
        const speedNorm = Phaser.Math.Clamp(this.kinVelX / this.maxGroundSpeed, 0, 1);
        const speedZoomOut = speedNorm * speedNorm * this.speedZoomOutMax;
        const altitudeZoom = Phaser.Math.Linear(this.nearZoom, this.farZoom, climbAmount);
        let targetZoom = Math.max(this.minGameplayZoom, altitudeZoom - speedZoomOut);


        // Hız yüksekken kamera daha hızlı takip eder
        const lerpSpeed = Phaser.Math.Linear(this.cameraLerp, this.cameraLerp * 2.2, speedNorm);
        cam.setZoom(Phaser.Math.Linear(cam.zoom, targetZoom, lerpSpeed));

        const visW = this.scale.width / cam.zoom;
        const visH = this.scale.height / cam.zoom;
        const targetScrollX = playerX - visW * 0.20;
        const targetScrollY = playerY - visH * 0.35 + downBias;

        if (!this.camInitialized) {
            this.camSmoothX = targetScrollX;
            this.camSmoothY = targetScrollY;
            this.camInitialized = true;
        } else {
            // Horizontal: slightly looser so the bike can lead ahead
            const lerpX = 1 - Math.pow(1 - 0.20, this.currentDt);
            // Vertical: tighter when on ground, looser in air
            const vBase = this.kinOnGround ? 0.18 : 0.10;
            const lerpY = 1 - Math.pow(1 - vBase, this.currentDt);
            this.camSmoothX += (targetScrollX - this.camSmoothX) * lerpX;
            this.camSmoothY += (targetScrollY - this.camSmoothY) * lerpY;
        }
        cam.scrollX = this.camSmoothX;
        cam.scrollY = this.camSmoothY;
    }
}
