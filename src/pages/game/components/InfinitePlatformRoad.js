import config from "../utils/config.js";
import { WORLD_SCROLL_EVENT } from "../utils/gameEvents.js";

/** @param {unknown} entry */
function isGapStripEntry(entry) {
    return (
        entry !== null &&
        typeof entry === "object" &&
        Array.isArray(entry.gapStrip) &&
        entry.gapStrip.length === 3 &&
        entry.gapStrip.every((k) => typeof k === "string")
    );
}

/** Positive offset moves the strip down (align when gap art sits visually above normal platforms). */
function gapStripVerticalAdjust(entry) {
    if (!isGapStripEntry(entry)) return 0;
    const v = entry.offsetY;
    return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

export default class InfinitePlatformRoad {
    /**
     * @param {Phaser.Scene} scene
     * @param {object} options
     * @param {Array<string | { gapStrip: [string, string, string], offsetY?: number }>} options.textureKeys
     *        Cycle of segment visuals. Use `{ gapStrip: [...], offsetY?: n }` for a hazard strip:
     *        left/right get Arcade static bodies; center is an image with no physics.
     *        `offsetY` (px): shift the whole strip down (+) or up (-) so the walk line matches `Platform.png`.
     */
    constructor(scene, options) {
        const {
            y: baseY,
            textureKeys,
            segmentWidth,
            segmentHeight,
            padding = 0,
            depth = 1,
            elevationOptions = [0],
            extraSegments = 10,
            items = null,
            /** Shrink the physics body from the top so collision sits on the walk surface (px). */
            physicsInsetTop = 0,
            /** Keep only solid platforms for this long, then allow gap entries. */
            gapStartDelayMs = 0,
            /** Hide all powerups and threats for this many ms after creation, then fade them in. */
            itemsStartDelayMs = 0,
        } = options;

        if (!textureKeys?.length) {
            throw new Error("InfinitePlatformRoad: textureKeys must be a non-empty array");
        }
        for (const entry of textureKeys) {
            if (typeof entry === "string") continue;
            if (isGapStripEntry(entry)) continue;
            throw new Error(
                "InfinitePlatformRoad: each textureKeys entry must be a string or { gapStrip: [left, center, right] }"
            );
        }
        if (!elevationOptions?.length) {
            throw new Error("InfinitePlatformRoad: elevationOptions must be a non-empty array");
        }

        this.scene = scene;
        this.textureKeys = textureKeys;
        this.segmentWidth = segmentWidth;
        this.segmentHeight = segmentHeight;
        this.padding = padding;
        this.spacing = segmentWidth + padding;
        this.halfW = segmentWidth / 2;
        this.baseY = baseY;
        this.elevationOptions = elevationOptions;
        this.itemsConfig = items;
        this.physicsInsetTop = physicsInsetTop;
        this.segmentDepth = depth;
        this.gapStartDelayMs = Math.max(0, gapStartDelayMs);
        this._gapEnabledAt = this.scene.time.now + this.gapStartDelayMs;
        this.solidTextureKeys = this.textureKeys.filter((entry) => typeof entry === "string");
        if (this.gapStartDelayMs > 0 && this.solidTextureKeys.length === 0) {
            throw new Error(
                "InfinitePlatformRoad: gapStartDelayMs requires at least one solid texture key"
            );
        }

        this.segmentItems = new Map();
        if (this.itemsConfig) {
            this.powerupGroup = scene.physics.add.staticGroup();
            this.threatGroup = scene.physics.add.staticGroup();
            this.itemDepth = depth + (this.itemsConfig.depthOffset ?? 1);
        } else {
            this.powerupGroup = null;
            this.threatGroup = null;
            this.itemDepth = depth;
        }
        /** Shuffled bag for an exact threat:powerup ratio (refilled when empty). */
        this._itemBag = [];

        /** Items are hidden until this flag becomes true (driven by itemsStartDelayMs). */
        this._itemsReady = !itemsStartDelayMs || itemsStartDelayMs <= 0;
        if (!this._itemsReady) {
            scene.time.delayedCall(itemsStartDelayMs, () => {
                this._itemsReady = true;
                for (const item of this.segmentItems.values()) {
                    item.setAlpha(1);
                    if (item.body) item.body.enable = true;
                }
            });
        }

        this.segments = [];
        this.staticGroup = scene.physics.add.staticGroup();

        const count =
            Math.ceil(config.width / this.spacing) + extraSegments;
        let cx = this.halfW;
        for (let i = 0; i < count; i++) {
            const entry = this._pickTextureEntry(i);
            const segment = this._createSegmentFromEntry(cx, entry);
            this.segments.push(segment);
            this._trySpawnItemForSegment(segment);
            cx += this.spacing;
        }

        this._onScroll = this._onScroll.bind(this);
        scene.events.on(WORLD_SCROLL_EVENT, this._onScroll);
    }

    _isGapStrip(segment) {
        return segment?.type === "gapStrip";
    }

    _segmentX(segment) {
        return segment.x;
    }

    _setSegmentWorldPosition(segment, x, y) {
        if (this._isGapStrip(segment)) {
            segment.x = x;
            segment.y = y;
            this._layoutGapStrip(segment);
        } else {
            segment.setPosition(x, y);
        }
    }

    _gapsEnabled() {
        return this.scene.time.now >= this._gapEnabledAt;
    }

    _pickTextureEntry(indexHint = 0) {
        if (!this._gapsEnabled()) {
            const solids = this.solidTextureKeys;
            return solids[indexHint % solids.length];
        }
        return this.textureKeys[indexHint % this.textureKeys.length];
    }

    _createSegmentFromEntry(cx, entry) {
        const baseY = this._randomElevationY();
        const y = baseY + (isGapStripEntry(entry) ? gapStripVerticalAdjust(entry) : 0);
        return isGapStripEntry(entry)
            ? this._createGapStripSegment(cx, y, entry.gapStrip, entry)
            : this._createSimpleSegment(cx, y, entry);
    }

    _destroySegment(segment) {
        if (this._isGapStrip(segment)) {
            this.staticGroup.remove(segment.left, true, true);
            this.staticGroup.remove(segment.right, true, true);
            segment.center.destroy();
            return;
        }
        this.staticGroup.remove(segment, true, true);
    }

    _createSimpleSegment(cx, cy, textureKey) {
        const sprite = this.scene.physics.add.staticSprite(cx, cy, textureKey);
        sprite.setDepth(this.segmentDepth);
        sprite.setDisplaySize(this.segmentWidth, this.segmentHeight);
        sprite.refreshBody();
        this._applySegmentPhysics(sprite);
        this.staticGroup.add(sprite);
        return sprite;
    }

    _createGapStripSegment(cx, cy, [keyLeft, keyCenter, keyRight], sourceEntry) {
        const scene = this.scene;
        const tw = this.segmentWidth / 3;
        const h = this.segmentHeight;
        const d = this.segmentDepth;

        const left = scene.physics.add.staticSprite(cx, cy, keyLeft);
        const center = scene.add.image(cx, cy, keyCenter);
        const right = scene.physics.add.staticSprite(cx, cy, keyRight);

        left.setDepth(d);
        center.setDepth(d);
        right.setDepth(d);

        const segment = {
            type: "gapStrip",
            x: cx,
            y: cy,
            left,
            center,
            right,
            gapAlignOffsetY: gapStripVerticalAdjust(sourceEntry),
        };
        this._layoutGapStrip(segment);
        this.staticGroup.add(left);
        this.staticGroup.add(right);

        return segment;
    }

    _layoutGapStrip(segment) {
        const tw = this.segmentWidth / 3;
        const h = this.segmentHeight;
        const { x: cx, y: cy, left, center, right } = segment;
        const x0 = cx - this.segmentWidth / 2;

        left.setPosition(x0 + tw / 2, cy);
        center.setPosition(x0 + tw + tw / 2, cy);
        right.setPosition(x0 + tw * 2 + tw / 2, cy);

        left.setDisplaySize(tw, h);
        center.setDisplaySize(tw, h);
        right.setDisplaySize(tw, h);

        left.refreshBody();
        right.refreshBody();
        this._applySegmentPhysics(left);
        this._applySegmentPhysics(right);
    }

    /**
     * Arcade `refreshBody()` syncs position/size to the full sprite but does not clear `offset`.
     * Reset offset, then shrink the body and push it down so the top edge matches the walk surface.
     */
    _applySegmentPhysics(sprite) {
        const inset = this.physicsInsetTop;
        if (!inset || inset <= 0) return;
        const body = sprite.body;
        if (!body) return;
        const w = sprite.displayWidth;
        const h = sprite.displayHeight;
        if (h <= inset) return;
        body.offset.set(0, 0);
        body.setSize(w, h - inset, false);
        body.setOffset(0, inset);
    }

    _randomElevationY() {
        const stepUp =
            this.elevationOptions[
            Math.floor(Math.random() * this.elevationOptions.length)
            ];
        return this.baseY - stepUp;
    }

    _animateItem(item) {
        const baseY = item.y;
        const floatAmt = 9;
        const rotateDeg = 10;
        const floatDur = 1100 + Math.random() * 500;
        const rotDur   = 1800 + Math.random() * 700;

        /** Start at top of float range so the motion is centred around baseY. */
        item.y = baseY - floatAmt;

        this.scene.tweens.add({
            targets: item,
            y: baseY + floatAmt,
            duration: floatDur,
            ease: "Sine.easeInOut",
            yoyo: true,
            repeat: -1,
            onUpdate: () => item.refreshBody(),
        });

        this.scene.tweens.add({
            targets: item,
            angle: rotateDeg,
            duration: rotDur,
            ease: "Sine.easeInOut",
            yoyo: true,
            repeat: -1,
            /** Random phase so neighbouring items don't all rotate in sync. */
            delay: Math.random() * rotDur,
        });
    }

    _clearItemForSegment(segment) {
        if (!this.itemsConfig) return;
        const item = this.segmentItems.get(segment);
        if (!item) return;
        this.segmentItems.delete(segment);
        this.scene.tweens.killTweensOf(item);
        const g =
            item.getData("kind") === "powerup"
                ? this.powerupGroup
                : this.threatGroup;
        g.remove(item, true, true);
    }

    /**
     * Remove a powerup or threat when the player collects / hits it.
     * Clears `segmentItems` so recycling does not keep a stale reference.
     * @param {Phaser.Physics.Arcade.Sprite} item
     */
    removeCollectedItem(item) {
        if (!this.itemsConfig || !item?.active) return;
        for (const [segment, sprite] of this.segmentItems.entries()) {
            if (sprite === item) {
                this.segmentItems.delete(segment);
                break;
            }
        }
        this.scene.tweens.killTweensOf(item);
        const g =
            item.getData("kind") === "powerup"
                ? this.powerupGroup
                : this.threatGroup;
        if (g) {
            g.remove(item, true, true);
        } else {
            item.destroy();
        }
    }

    /**
     * Shrink the static body of a powerup/threat sprite so the hitbox is smaller than the art.
     * `bodyScale` is a fraction (e.g. 0.6 → 60% of the display size); the body stays centered.
     */
    _applyItemBodyScale(item, cfg) {
        const scale = Number(cfg.bodyScale);
        if (!Number.isFinite(scale) || scale <= 0 || scale >= 1) return;
        const body = item.body;
        if (!body) return;
        const dw = item.displayWidth;
        const dh = item.displayHeight;
        const bw = dw * scale;
        const bh = dh * scale;
        body.setSize(bw, bh, false);
        body.setOffset((dw - bw) / 2, (dh - bh) / 2);
    }

    _pickOffsetYAbovePlatform(isPowerup) {
        const cfg = this.itemsConfig;
        if (isPowerup) {
            const range = cfg.powerupOffsetYRange;
            if (Array.isArray(range) && range.length === 2) {
                const [a, b] = range;
                const min = Math.min(a, b);
                const max = Math.max(a, b);
                return min + Math.random() * (max - min);
            }
            return cfg.offsetYAbovePlatform;
        }
        /** Threats: only discrete lanes (pick one entry at random), not a continuous range. */
        const lanes = cfg.threatOffsetYLanes ?? cfg.threatOffsetYRange;
        if (Array.isArray(lanes) && lanes.length >= 2) {
            return lanes[Math.floor(Math.random() * lanes.length)];
        }
        return cfg.offsetYAbovePlatform;
    }

    /**
     * Returns true if the next spawn should be a powerup. Uses a shuffled bag for an
     * exact ratio when `cfg.threatsPerPowerup` is provided, otherwise falls back to
     * weighted random with `cfg.powerupWeight`.
     */
    _nextItemIsPowerup() {
        const cfg = this.itemsConfig;
        const ratio = Number(cfg.threatsPerPowerup);
        if (Number.isFinite(ratio) && ratio >= 1) {
            if (this._itemBag.length === 0) {
                const threats = Math.floor(ratio);
                const bag = new Array(threats + 1);
                bag[0] = true;
                for (let i = 1; i <= threats; i++) bag[i] = false;
                for (let i = bag.length - 1; i > 0; i--) {
                    const j = Math.floor(Math.random() * (i + 1));
                    [bag[i], bag[j]] = [bag[j], bag[i]];
                }
                this._itemBag = bag;
            }
            return this._itemBag.pop();
        }
        return Math.random() < (cfg.powerupWeight ?? 0);
    }

    _trySpawnItemForSegment(segment) {
        if (!this.itemsConfig) return;
        const cfg = this.itemsConfig;
        if (Math.random() > cfg.spawnChance) return;

        const isPowerup = this._nextItemIsPowerup();
        const keys = isPowerup ? cfg.powerupKeys : cfg.threatKeys;
        if (!keys?.length) return;

        const tex = keys[Math.floor(Math.random() * keys.length)];
        let jitterX = 0;
        if (cfg.jitterX) {
            const [a, b] = cfg.jitterX;
            jitterX = a + Math.random() * (b - a);
        }

        const topY = segment.y - this.segmentHeight / 2;
        const offsetYAbovePlatform = this._pickOffsetYAbovePlatform(isPowerup);
        const iy = topY - offsetYAbovePlatform;
        const ix = segment.x + jitterX;

        const item = this.scene.physics.add.staticSprite(ix, iy, tex);
        item.setData("kind", isPowerup ? "powerup" : "threat");
        item.setDisplaySize(cfg.displayWidth, cfg.displayHeight);
        item.refreshBody();
        item.setDepth(this.itemDepth);
        this._applyItemBodyScale(item, cfg);

        if (!this._itemsReady) {
            item.setAlpha(0);
            if (item.body) item.body.enable = false;
        }

        this._animateItem(item);

        const g = isPowerup ? this.powerupGroup : this.threatGroup;
        g.add(item);
        this.segmentItems.set(segment, item);
    }

    _recycleAnyLeftmost() {
        let leftmost = null;
        let leftmostIndex = -1;
        let idx = 0;
        for (const s of this.segments) {
            if (!leftmost || this._segmentX(s) < this._segmentX(leftmost)) {
                leftmost = s;
                leftmostIndex = idx;
            }
            idx += 1;
        }
        const rightEdge = this._segmentX(leftmost) + this.halfW;
        if (rightEdge < 0) {
            this._clearItemForSegment(leftmost);
            let maxRight = -Infinity;
            for (const s of this.segments) {
                if (s !== leftmost) {
                    maxRight = Math.max(maxRight, this._segmentX(s) + this.halfW);
                }
            }
            const nx = maxRight + this.halfW + this.padding;
            const entry = this._pickTextureEntry(leftmostIndex);
            const wantsGap = isGapStripEntry(entry);
            const hasGap = this._isGapStrip(leftmost);

            if (wantsGap === hasGap) {
                const ny =
                    this._randomElevationY() +
                    (hasGap ? leftmost.gapAlignOffsetY : 0);
                this._setSegmentWorldPosition(leftmost, nx, ny);
                this._trySpawnItemForSegment(leftmost);
            } else {
                this._destroySegment(leftmost);
                const replacement = this._createSegmentFromEntry(nx, entry);
                this.segments[leftmostIndex] = replacement;
                this._trySpawnItemForSegment(replacement);
            }
            return true;
        }
        return false;
    }

    _onScroll(moveAmount) {
        for (const s of this.segments) {
            if (this._isGapStrip(s)) {
                s.x -= moveAmount;
                this._layoutGapStrip(s);
            } else {
                s.x -= moveAmount;
            }
        }
        for (const item of this.segmentItems.values()) {
            item.x -= moveAmount;
            item.refreshBody();
        }
        while (this._recycleAnyLeftmost()) {
            /* keep tucking segments that left the screen */
        }
        for (const s of this.segments) {
            if (this._isGapStrip(s)) {
                s.left.refreshBody();
                s.right.refreshBody();
                this._applySegmentPhysics(s.left);
                this._applySegmentPhysics(s.right);
            } else {
                s.refreshBody();
                this._applySegmentPhysics(s);
            }
        }
    }

    destroy() {
        this.scene.events.off(WORLD_SCROLL_EVENT, this._onScroll);
        for (const s of this.segments) {
            this._clearItemForSegment(s);
            if (this._isGapStrip(s)) {
                s.center.destroy();
            }
        }
        this.powerupGroup?.clear(true, true);
        this.threatGroup?.clear(true, true);
        this.staticGroup.clear(true, true);
        this.segments = [];
        this.segmentItems.clear();
    }
}
