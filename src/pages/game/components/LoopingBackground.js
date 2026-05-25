import config from "../utils/config.js";
import { WORLD_SCROLL_EVENT } from "../utils/gameEvents.js";

export default class LoopingBackground {
    constructor(scene, textureKey, speed = 1) {
        this.scene = scene;
        this.speed = speed;
        this.backgrounds = [];

        const tw =
            config.height *
            (config.backgroundTextureWidth / config.backgroundTextureHeight);
        const th = config.height;
        this._tileWidth = tw;

        const bg1 = scene.add
            .image(0, 0, textureKey)
            .setOrigin(0, 0)
            .setDisplaySize(tw, th);
        const bg2 = scene.add
            .image(tw, 0, textureKey)
            .setOrigin(0, 0)
            .setDisplaySize(tw, th);

        this.backgrounds.push(bg1, bg2);
        this._onUpdate = this._update.bind(this);
        scene.events.on("update", this._onUpdate);
    }

    _update(_time, delta) {
        if (!this.backgrounds || this.backgrounds.length < 2) return;
        const moveAmount = this.speed * (delta / 16.666);
        this.scene.events.emit(WORLD_SCROLL_EVENT, moveAmount);

        const w = this._tileWidth;
        this.backgrounds.forEach((bg) => {
            bg.x -= moveAmount;
            if (bg.x <= -w) {
                bg.x += 2 * w;
            }
        });
    }

    destroy() {
        this.scene.events.off("update", this._onUpdate);
        this.backgrounds.forEach((bg) => bg.destroy());
        this.backgrounds = [];
    }
}
