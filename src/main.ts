import Phaser from "phaser";
import Boot from "./scenes/Boot";
import Menu from "./scenes/Menu";
import Game from "./scenes/Game";
import { initSettings } from "./settings";
import { getAudioManager } from "./audio";
import { initSkinSelector } from "./skinSelector";

const isMobileDevice = window.matchMedia("(pointer: coarse)").matches;
const renderResolution = isMobileDevice
	? Math.min(window.devicePixelRatio || 1, 1.5)
	: (window.devicePixelRatio || 1);

const config: Phaser.Types.Core.GameConfig = {
	type: Phaser.AUTO,
	width: window.innerWidth,
	height: window.innerHeight,
	backgroundColor: "#000000", // pure black for neon
	parent: "game-container",
	// Render at the device's native pixel density (devicePixelRatio = 2 or 3 on Retina/mobile).
	// Without this the canvas is stretched from CSS pixels → blurry on high-DPI screens.
	resolution: renderResolution,
	scale: {
		mode: Phaser.Scale.RESIZE,
	},
	fps: {
		target: 120,
		limit: 120,
	},
	physics: {
		default: 'matter',
		matter: {
			debug: false, // Turn off debug lines, we will draw neon graphics
			gravity: { y: 0.55, x: 0 },
			// Fixed 60 fps physics step — guarantees identical behaviour at 30 / 60 / 120 fps.
			// Without this Matter integrates with the raw game delta (dt²), making gravity
			// 4× stronger at 30 fps than at 60 fps, causing inconsistent air arcs.
			runner: {
				fps: 60,
				isFixed: true,
				delta: 1000 / 60,
			},
		}
	},
	scene: [Boot, Menu, Game]
};

const game = new Phaser.Game(config);
(window as any).__phaserGame = game;

getAudioManager();
initSettings();
initSkinSelector();

export default game;
