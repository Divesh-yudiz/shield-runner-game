import Phaser from "phaser";
import gameLogo from '../../../assets/images/home/Game-Logo.png';

class Boot extends Phaser.Scene {
    constructor() {
        super("Boot");
    }
    preload() {
        this.load.image('game_logo', gameLogo);
    }
    create() {
        this.scene.stop('Boot');
        this.scene.start('Preload');
    }
}

export default Boot;