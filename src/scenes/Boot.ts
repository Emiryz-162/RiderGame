import Phaser from "phaser";
import { getAssetUrl } from "../assetUrls";

export default class Boot extends Phaser.Scene {

    constructor() {
        super("Boot");
    }

    preload() {
        this.load.pack("game-pack", getAssetUrl("assets/asset-pack.json"));
    }

    create() {
        this.scene.start("Menu");
    }
}
