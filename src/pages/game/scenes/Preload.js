import Phaser from "phaser";
import { assets, assetPaths } from "../utils/assets";
import config from "../utils/config";

class Preload extends Phaser.Scene {
    constructor() {
        super("Preload");
    }
    editorPreload() {
        assetPaths.images.forEach(({ key, path }) => {
            this.load.image(key, path);
        });
        assetPaths.spritesheets?.forEach(({ key, path, frameWidth, frameHeight }) => {
            this.load.spritesheet(key, path, { frameWidth, frameHeight });
        });
        assetPaths.sounds.forEach(({ key, path }) => {
            this.load.audio(key, path);
        });
    }
    editorCreate() {
        const logo = this.add.image(config.centerX, config.centerY, assets.game_logo);
        const maxLogoW = config.width * 0.4;
        if (logo.width > maxLogoW) logo.setScale(maxLogoW / logo.width);

        this.txt_progress = this.add.text(config.centerX, config.centerY + 400, "0%",
            { fontFamily: config.fonts.text, fontSize: '44px', color: '#ffffff', align: 'center', });
        this.txt_progress.setOrigin(0.5, 0.5);
    }
    preload() {
        this.editorCreate();
        this.editorPreload();

        this.load.on(Phaser.Loader.Events.PROGRESS, (progress) => {
            const currentProgress = progress;
            this.txt_progress.setText(`${(currentProgress * 100).toFixed(0)}%`);
        });
        this.load.on(Phaser.Loader.Events.COMPLETE, () => {
            this.scene.stop('Preload');
            this.scene.start('Level', {
                isMusic: true,
                isSound: true,
                avatar: 'boy',
            });
        });
    }
}

export default Preload;