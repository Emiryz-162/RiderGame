import Phaser from "phaser";
import { getAudioManager } from "../audio";
import { getMotorcycleAssetUrl } from "../assetUrls";

export default class Menu extends Phaser.Scene {
    private score: number = 0;
    private isGameOver: boolean = false;
    private readonly audio = getAudioManager();
    private menuFxCleanup: (() => void) | null = null;
    
    // Trail Efekti (Ghost) Değişkenleri
    private ghostPool: HTMLImageElement[] = [];
    private ghostHistory: { vX: number }[] = [];
    private ghostFrameCounter: number = 0;
    private readonly GHOST_COUNT = 8;
    private readonly GHOST_SAMPLE_EVERY = 3;
    private virtualX: number = 0;
    private readonly virtualSpeed: number = 12; // Hızı yarıya indirildi

    constructor() {
        super("Menu");
    }

    create(data: { isGameOver?: boolean, score?: number, fromTutorial?: boolean }) {
        this.cleanupMenuFx();
        this.isGameOver = data.isGameOver || false;
        this.score = data.score || 0;
        this.audio.startMusic("menu");
        this.audio.stopEngine();

        // Score is submitted directly in Game.handleGameOver — no duplicate call here

        // Clean dark background — UI is handled by DOM
        this.cameras.main.setBackgroundColor(0x0c0c14);

        // Update motorcycle hero image with selected skin
        const motoHero = document.querySelector(".moto-hero") as HTMLImageElement | null;
        if (motoHero) {
            const skin = localStorage.getItem("selectedSkin") || "blue";
            motoHero.src = getMotorcycleAssetUrl(skin);
        }

        // Show UI layer
        const uiLayer = document.getElementById("ui-layer");
        if (uiLayer) {
            uiLayer.style.display = "flex";
            // Giriş animasyonunu hazırla (elemanlar gizli başlar)
            uiLayer.classList.remove("menu-entering");
            void uiLayer.offsetWidth;
            uiLayer.classList.add("menu-entering");
            setTimeout(() => uiLayer.classList.remove("menu-entering"), 1200);
            this.enableMenuFx(uiLayer);
        }

        // DOM overlay'i kaldır — canvas + DOM birlikte belirir
        const fd = document.getElementById("scene-fade");
        if (fd) {
            fd.classList.remove("fade-in");
            // Küçük gecikme: Menu sahnesi render edilsin, sonra fade out başlasın
            setTimeout(() => fd.classList.add("fade-out"), 60);
        }

        // Score display
        const scoreDisplay = document.getElementById("score-display");
        if (scoreDisplay) scoreDisplay.classList.toggle("hidden", !this.isGameOver);

        const hudScore = document.getElementById("hud-score");
        if (hudScore) hudScore.innerText = this.score.toString();

        // Best score is handled by the platform leaderboard — hide local best display
        const bestDisplay = document.getElementById("best-display");
        if (bestDisplay) bestDisplay.style.display = "none";

        // Play button
        const playBtnText = document.getElementById("play-btn-text");
        if (playBtnText) playBtnText.innerText = this.isGameOver ? "REPLAY" : "PLAY";

        const playBtn = document.getElementById("play-btn");
        if (playBtn) {
            playBtn.onclick = () => {
                this.audio.unlockFromUserGesture();
                this.audio.playUIButton();
                if (typeof (window as any).triggerHaptic === "function") {
                    (window as any).triggerHaptic("medium");
                }
                if (uiLayer) uiLayer.style.display = "none";
                this.cleanupMenuFx();
                this.scene.start("Game", { mode: "game" });
            };
        }

        const tutorialBtn = document.getElementById("tutorial-btn");
        if (tutorialBtn) {
            tutorialBtn.onclick = () => {
                this.audio.unlockFromUserGesture();
                this.audio.playUIButton();
                if (typeof (window as any).triggerHaptic === "function") {
                    (window as any).triggerHaptic("light");
                }
                if (uiLayer) uiLayer.style.display = "none";
                this.cleanupMenuFx();
                this.scene.start("Game", { mode: "tutorial" });
            };
        }

        this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
            this.cleanupMenuFx();
            this.cleanupGhostTrail();
        });

        // Initialize ghost trail
        this.initGhostTrail();

        (window as any).render_game_to_text = () => JSON.stringify({
            mode: "menu",
            score: this.score,
            isGameOver: this.isGameOver
        });
    }

    private enableMenuFx(uiLayer: HTMLElement) {
        document.body.classList.add("menu-live");
        uiLayer.classList.add("menu-live");
        uiLayer.style.setProperty("--mx", "0");
        uiLayer.style.setProperty("--my", "0");

        const onPointerMove = (event: PointerEvent) => {
            const nx = Phaser.Math.Clamp((event.clientX / window.innerWidth - 0.5) * 2, -1, 1);
            const ny = Phaser.Math.Clamp((event.clientY / window.innerHeight - 0.5) * 2, -1, 1);
            uiLayer.style.setProperty("--mx", nx.toFixed(3));
            uiLayer.style.setProperty("--my", ny.toFixed(3));
        };

        const onPointerLeave = () => {
            uiLayer.style.setProperty("--mx", "0");
            uiLayer.style.setProperty("--my", "0");
        };

        window.addEventListener("pointermove", onPointerMove);
        window.addEventListener("pointerleave", onPointerLeave);

        this.menuFxCleanup = () => {
            window.removeEventListener("pointermove", onPointerMove);
            window.removeEventListener("pointerleave", onPointerLeave);
            uiLayer.classList.remove("menu-live");
            uiLayer.style.setProperty("--mx", "0");
            uiLayer.style.setProperty("--my", "0");
            document.body.classList.remove("menu-live");
        };
    }

    private cleanupMenuFx() {
        if (!this.menuFxCleanup) return;
        this.menuFxCleanup();
        this.menuFxCleanup = null;
    }

    private initGhostTrail() {
        this.ghostPool = [];
        this.ghostHistory = [];
        this.ghostFrameCounter = 0;
        this.virtualX = 0;

        document.querySelectorAll(".ghost-trail").forEach(el => el.remove());

        const motoArea = document.querySelector(".moto-area");
        if (motoArea) {
            for (let i = 0; i < this.GHOST_COUNT; i++) {
                const ghost = document.createElement("img");
                // "moto-hero" sınıfını kaldırarak drop-shadow parlama yığılmasını önlüyoruz (statik blob olmasın)
                ghost.className = "ghost-trail";
                ghost.style.position = "absolute";
                ghost.style.top = "0";
                ghost.style.left = "0";
                ghost.style.width = "100%"; // Orijinal motor boyutunu kopyalar, mobilde taşmaz
                ghost.style.height = "auto";
                ghost.style.opacity = "0";
                ghost.style.pointerEvents = "none";
                ghost.style.zIndex = "10"; // Motorun arkasında olacak
                // Orijinal görünümü bozmadan sadece şeffaflıkla iz yapıyoruz
                ghost.style.filter = "none"; 
                motoArea.appendChild(ghost);
                this.ghostPool.push(ghost);
            }
        }
    }

    private cleanupGhostTrail() {
        document.querySelectorAll(".ghost-trail").forEach(el => el.remove());
        this.ghostPool = [];
    }

    update(time: number, _delta: number) {
        const uiLayer = document.getElementById("ui-layer");
        if (!uiLayer || uiLayer.style.display === "none") return;

        this.virtualX += this.virtualSpeed;
        this.ghostFrameCounter++;

        if (this.ghostFrameCounter % this.GHOST_SAMPLE_EVERY === 0) {
            this.ghostHistory.unshift({ vX: this.virtualX });
            if (this.ghostHistory.length > this.GHOST_COUNT) this.ghostHistory.pop();
        }

        const hero = document.querySelector<HTMLImageElement>('.moto-hero:not(.ghost-trail)');
        if (!hero) return;

        // Orijinal motosikleti öne almak için ayarlarını güçlendiriyoruz
        if (hero.style.zIndex !== "20") {
            hero.style.position = "relative";
            hero.style.zIndex = "20";
        }

        const currentSrc = hero.src;
        const ghostSpeedRatio = 1.0; 

        for (let i = 0; i < this.ghostPool.length; i++) {
            const ghost = this.ghostPool[i];
            if (i < this.ghostHistory.length) {
                const snap = this.ghostHistory[i];
                const t = (i + 1) / (this.GHOST_COUNT + 1);
                
                // virtualX - snap.vX negatif değerdir
                // Hızı ve uzunluğu bağımsız ayarlamak adına dx'i sıkıştırıyoruz
                let dx = (snap.vX - this.virtualX) * 0.8; // Orijinalin ~2.5 katı kısalıkta bir iz (hızdan%50 + çarpandan%20)
                
                // Çok çok hafif bir rüzgar/dalgalanma hissi
                let dy = Math.sin(time * 0.012 - i * 0.6) * 1.5;
                let rot = Math.sin(time * 0.008 - i * 0.4) * 0.5;
                
                ghost.style.transform = `translate(${dx}px, ${dy}px) rotate(${rot}deg)`;
                ghost.style.opacity = ((1 - t) * 0.38 * ghostSpeedRatio).toString();
                if (ghost.src !== currentSrc) ghost.src = currentSrc;
                ghost.style.display = "block";
            } else {
                ghost.style.display = "none";
            }
        }
    }
}
