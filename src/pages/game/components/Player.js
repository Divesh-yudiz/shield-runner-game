import Phaser from "phaser";
import {
    CHARACTER_RUN_FRAME,
    CHARACTER_RUN_FRAME_COUNT,
    CHARACTER_RUN_TEXTURE_KEY,
    assets,
} from "../utils/assets.js";
import config from "../utils/config.js";

const ANIM_RUN = "player-run";

export default class Player {
    /**
     * @param {Phaser.Scene} scene
     * @param {number} x Fixed world X — runner stays here while the road scrolls.
     * @param {number} y World Y of the floor under the player (matches platform walk surface).
     * @param {object} options
     * @param {Phaser.Physics.Arcade.StaticGroup} options.platformGroup
     * @param {string} [options.textureKey]
     * @param {number} [options.displayHeight] Display height in game pixels (width follows frame aspect).
     * @param {number} [options.depth]
     * @param {number} [options.gravityY]
     * @param {number} [options.runFrameRate]
     * @param {number} [options.forwardXClampMax]
     * @param {number} [options.maxHealth] Max health points (= 100% when set to 100).
     */
    constructor(scene, x, y, options) {
        const {
            platformGroup,
            textureKey = CHARACTER_RUN_TEXTURE_KEY,
            displayHeight = 240,
            depth = 12,
            gravityY = 2200,
            runFrameRate = 22,
            maxVelocityY = 1600,
            /** Fraction of body width/height for a tighter hitbox (0–1). */
            bodyScaleX = 0.42,
            bodyScaleY = 0.92,
            forwardXClampMax = config.width * 0.56,
            /** Total points = 100% (threats/shields change by percentage amounts). */
            maxHealth = 100,
        } = options;

        if (!platformGroup) {
            throw new Error("Player: platformGroup is required");
        }

        this.scene = scene;
        this.textureKey = textureKey;

        this.maxHealth = Math.max(1, Math.round(maxHealth));
        this.health = this.maxHealth;
        this._syncHealthRegistry();

        this.sprite = scene.physics.add.sprite(x, y, textureKey);
        this.sprite.setOrigin(0.5, 1);
        const scale = displayHeight / CHARACTER_RUN_FRAME.height;
        this.sprite.setScale(scale);
        this._baseScale = scale;
        this.sprite.setDepth(depth);
        this.sprite.refreshBody();

        const body = this.sprite.body;
        body.setGravityY(gravityY);
        body.setMaxVelocity(800, maxVelocityY);
        /** No screen bounds — player can fall off when there is no platform. */
        body.setCollideWorldBounds(false);

        const fw = CHARACTER_RUN_FRAME.width;
        const fh = CHARACTER_RUN_FRAME.height;
        const bw = fw * bodyScaleX;
        const bh = fh * bodyScaleY;
        body.offset.set(0, 0);
        body.setSize(bw, bh, false);
        body.setOffset((fw - bw) / 2, fh - bh);

        // Store local-space body params so we can restore the same WORLD-SPACE
        // dimensions after any scale change (world size = local * scale).
        this._fixedBodyLocal = { w: bw, h: bh, ox: (fw - bw) / 2, oy: fh - bh };

        this._slideVisualTimer = null;
        this._slideVisualOffsetPx = 0;

        scene.physics.add.collider(this.sprite, platformGroup);

        if (CHARACTER_RUN_FRAME_COUNT > 0) {
            if (scene.anims.exists(ANIM_RUN)) {
                scene.anims.remove(ANIM_RUN);
            }
            scene.anims.create({
                key: ANIM_RUN,
                frames: Array.from({ length: CHARACTER_RUN_FRAME_COUNT }, (_, i) => ({
                    key: `character_run_${i}`,
                })),
                frameRate: runFrameRate,
                repeat: -1,
            });
            this.sprite.play(ANIM_RUN);
        }

        /** Screen-fixed run: world X stays put while platforms scroll (see `LoopingBackground`). */
        this._fixedWorldX = x;
        this._forwardXClampMin = x;
        this._forwardXClampMax = forwardXClampMax;
        this._xShiftTween = null;
        /** Set during `moveToX`; cleared on complete. If `_moveForward` stops that tween, we still run this (scroll must start). */
        this._onIntroMoveToXComplete = null;
        /** Pause the run anim while jumping; resume after the body lands again. */
        this._jumpInProgress = false;
        this._hasLeftGround = false;

        /** Shield (Green-Glow) aura. Active = on; lifespan ticks down each frame. */
        this._shieldActive = false;
        this._shieldDurationMs = 8000;
        this._shieldHitCostMs = 2500;
        this._shieldDeactivateAt = 0;
        this._shieldGlow = null;
        this._shieldGlowTween = null;

        this._onPostUpdate = () => {
            const body = this.sprite?.body;
            if (!body) return;
            this.sprite.x = this._fixedWorldX;
            body.velocity.x = 0;

            if (this._jumpInProgress) {
                const grounded = body.blocked.down || body.touching.down;
                if (!grounded) {
                    this._hasLeftGround = true;
                } else if (this._hasLeftGround) {
                    this._jumpInProgress = false;
                    this._hasLeftGround = false;
                    const anims = this.sprite.anims;
                    if (anims) {
                        if (anims.isPaused) anims.resume();
                        else if (!anims.isPlaying) anims.play(ANIM_RUN, true);
                    }
                }
            }

            if (this._shieldActive) {
                if (this.scene.time.now >= this._shieldDeactivateAt) {
                    this._deactivateShield();
                } else if (this._shieldGlow) {
                    this._shieldGlow.x = this.sprite.x;
                    this._shieldGlow.y = this.sprite.y - this.sprite.displayHeight / 2;
                }
            }
        };
        scene.events.on("postupdate", this._onPostUpdate);
    }

    /**
     * Turn on the green-glow aura over the player and (re)start its lifespan timer.
     * Calling again while already active resets / extends the lifespan to full.
     */
    activateShield(durationMs = this._shieldDurationMs) {
        const lifespan = Math.max(0, Math.floor(durationMs));
        if (lifespan <= 0) return;
        this._shieldActive = true;
        this._shieldDeactivateAt = this.scene.time.now + lifespan;

        if (!this._shieldGlow) {
            const glow = this.scene.add.image(
                this.sprite.x,
                this.sprite.y - this.sprite.displayHeight / 2,
                "shield_glow"
            );
            glow.setDepth(this.sprite.depth + 1);
            const glowSize = Math.max(this.sprite.displayHeight * 1.4, 220);
            glow.setDisplaySize(glowSize, glowSize);
            glow.setBlendMode(Phaser.BlendModes.ADD);
            glow.setAlpha(0);
            this._shieldGlow = glow;

            const fullScaleX = glow.scaleX;
            const fullScaleY = glow.scaleY;
            glow.setScale(0);

            this.scene.tweens.add({
                targets: glow,
                scaleX: fullScaleX,
                scaleY: fullScaleY,
                alpha: 0.85,
                duration: 350,
                ease: "Back.easeOut",
                onComplete: () => {
                    if (!this._shieldGlow) return;
                    this._shieldGlowTween = this.scene.tweens.add({
                        targets: glow,
                        alpha: { from: 0.65, to: 0.95 },
                        scaleX: { from: fullScaleX * 0.95, to: fullScaleX * 1.05 },
                        scaleY: { from: fullScaleY * 0.95, to: fullScaleY * 1.05 },
                        duration: 600,
                        yoyo: true,
                        repeat: -1,
                        ease: "Sine.easeInOut",
                    });
                },
            });
        } else {
            this._shieldGlow.setVisible(true);
        }

        this._emitShieldChanged();
    }

    /**
     * Threat hit while shielded — subtract from lifespan instead of damaging health.
     * @returns {boolean} true if a hit was absorbed by the shield.
     */
    consumeShieldHit(amountMs = this._shieldHitCostMs) {
        if (!this._shieldActive) return false;
        const cost = Math.max(0, Math.floor(amountMs));
        this._shieldDeactivateAt -= cost;
        if (this.scene.time.now >= this._shieldDeactivateAt) {
            this._deactivateShield();
        } else {
            this._emitShieldChanged();
        }
        return true;
    }

    _deactivateShield() {
        this._shieldActive = false;
        this._shieldDeactivateAt = 0;
        if (this._shieldGlowTween) {
            this._shieldGlowTween.stop();
            this._shieldGlowTween = null;
        }
        if (this._shieldGlow) {
            this._shieldGlow.destroy();
            this._shieldGlow = null;
        }
        this._emitShieldChanged();
    }

    isShieldActive() {
        return this._shieldActive;
    }

    getShieldRemainingMs() {
        if (!this._shieldActive) return 0;
        return Math.max(0, this._shieldDeactivateAt - this.scene.time.now);
    }

    _emitShieldChanged() {
        const remainingMs = this.getShieldRemainingMs();
        const payload = {
            active: this._shieldActive,
            remainingMs,
            durationMs: this._shieldDurationMs,
            percent:
                this._shieldDurationMs > 0
                    ? Math.round((remainingMs / this._shieldDurationMs) * 100)
                    : 0,
        };
        this.scene.game.registry.set("playerShield", payload);
        this.scene.events.emit("player-shield-changed", payload);
    }

    _syncHealthRegistry() {
        const pct =
            this.maxHealth > 0
                ? Math.round((this.health / this.maxHealth) * 100)
                : 0;
        this.scene.game.registry.set("playerHealth", {
            current: this.health,
            max: this.maxHealth,
            percent: pct,
        });
    }

    /** Health as 0–100% of max (rounded). */
    getHealthPercent() {
        if (this.maxHealth <= 0) return 0;
        return Math.round((this.health / this.maxHealth) * 100);
    }

    /** @returns {boolean} still alive */
    takeDamage(amount = 1) {
        const n = Math.max(0, Math.round(amount));
        if (n === 0 || this.health <= 0) return false;
        this.health = Math.max(0, this.health - n);
        this._syncHealthRegistry();
        this._playHitFlash();
        this.scene.events.emit("player-health-changed", {
            current: this.health,
            max: this.maxHealth,
            percent: this.getHealthPercent(),
            delta: -n,
        });
        if (this.health <= 0) {
            this.scene.events.emit("player-died");
        }
        return this.health > 0;
    }

    _playHitFlash() {
        if (!this.sprite) return;

        // Cancel any in-progress hit flash so hits don't stack
        if (this._hitFlashTween) {
            this._hitFlashTween.stop();
            this._hitFlashTween = null;
        }

        const sprite = this.sprite;

        // Three rapid blinks: red-tinted + semi-transparent → normal
        const BLINK_COUNT = 4;
        const BLINK_HALF_MS = 150;

        let blink = 0;
        const doStep = () => {
            if (!sprite?.active) return;
            const isRedPhase = (blink % 2 === 0);
            sprite.setTint(isRedPhase ? 0xff4444 : 0xffffff);
            sprite.setAlpha(isRedPhase ? 0.45 : 1);
            blink++;
            if (blink < BLINK_COUNT * 2) {
                this._hitFlashTween = this.scene.time.delayedCall(BLINK_HALF_MS, doStep);
            } else {
                // Restore to normal
                sprite.clearTint();
                sprite.setAlpha(1);
                this._hitFlashTween = null;
            }
        };
        doStep();
    }

    heal(amount = 1) {
        const n = Math.max(0, Math.round(amount));
        if (n === 0 || this.health >= this.maxHealth) return;
        const prev = this.health;
        this.health = Math.min(this.maxHealth, this.health + n);
        if (this.health === prev) return;
        this._syncHealthRegistry();
        this.scene.events.emit("player-health-changed", {
            current: this.health,
            max: this.maxHealth,
            percent: this.getHealthPercent(),
            delta: this.health - prev,
        });
    }

    resetHealth() {
        this.health = this.maxHealth;
        this._syncHealthRegistry();
        this.scene.events.emit("player-health-changed", {
            current: this.health,
            max: this.maxHealth,
            percent: this.getHealthPercent(),
            delta: 0,
        });
    }

    isAlive() {
        return this.health > 0;
    }

    _clearSlideVisualTimer() {
        if (this._slideVisualTimer) {
            this.scene.time.removeEvent(this._slideVisualTimer);
            this._slideVisualTimer = null;
        }
    }

    /**
     * Re-apply a constant WORLD-SPACE physics body after any scale change.
     *
     * Phaser body dimensions are in local (pre-scale) frame coords:
     *   world_size = local_size × scale
     * Sprite origin is (0.5, 1), so the correct local offsets for a body that
     * sits at the same world position regardless of scale are:
     *   ox = (frameW - localW) / 2
     *   oy = frameH - localH
     * These are the same formulas used at init — just recalculated for the new
     * local size.
     */
    /**
     * @param {number} [heightScale] Multiplier applied to the world-space body height (default 1).
     *   Pass 0.5 for the slide frame to shrink the body from the top while keeping
     *   it bottom-anchored (feet stay on the platform).
     */
    _reapplyFixedBody(heightScale = 1) {
        const body = this.sprite?.body;
        if (!body) return;

        const ratio = this._baseScale / this.sprite.scaleX;
        const { w, h } = this._fixedBodyLocal;
        const newW = w * ratio;
        const newH = h * ratio * heightScale;

        // Use the CURRENT frame's pixel dimensions for offset so that
        // body.bottom === sprite.y (origin 1) and body.centerX === sprite.x (origin 0.5)
        // regardless of whether the active texture is the run strip or the slide frame.
        const fw = this.sprite.frame?.realWidth  ?? CHARACTER_RUN_FRAME.width;
        const fh = this.sprite.frame?.realHeight ?? CHARACTER_RUN_FRAME.height;

        body.setSize(newW, newH, false);
        body.setOffset((fw - newW) / 2, fh - newH);
    }

    _restoreRunAnim() {
        if (!this.sprite?.active) return;
        this.sprite.setScale(this._baseScale);
        // Set texture FIRST so frame.realWidth/Height reflect the run frame (512×512)
        // before _reapplyFixedBody reads them for offset calculation.
        this.sprite.setTexture(CHARACTER_RUN_TEXTURE_KEY);
        this._reapplyFixedBody();

        // Undo the visual-down offset that was applied during slide.
        // sprite.y is still shifted down by _slideVisualOffsetPx; Phaser's next
        // preUpdate would re-derive body.y from it and place the body below the
        // platform. Correcting both sprite.y and body.y together keeps them in
        // sync and ensures the character stays grounded.
        if (this._slideVisualOffsetPx) {
            this.sprite.y -= this._slideVisualOffsetPx;
            if (this.sprite.body) {
                this.sprite.body.y -= this._slideVisualOffsetPx;
            }
            this._slideVisualOffsetPx = 0;
        }

        if (!this.sprite.anims?.isPlaying) {
            this.sprite.play(ANIM_RUN, true);
        } else if (this.sprite.anims?.isPaused) {
            this.sprite.anims.resume();
        }
    }

    _moveForward(distance, durationMs = 120) {
        if (!Number.isFinite(distance) || distance <= 0) return;
        const targetX = Math.min(
            this._forwardXClampMax,
            Math.max(this._forwardXClampMin, this._fixedWorldX + distance)
        );
        if (this._xShiftTween) {
            this._xShiftTween.stop();
            this._xShiftTween = null;
            if (this._onIntroMoveToXComplete) {
                const cb = this._onIntroMoveToXComplete;
                this._onIntroMoveToXComplete = null;
                cb();
            }
        }
        const state = { x: this._fixedWorldX };
        this._xShiftTween = this.scene.tweens.add({
            targets: state,
            x: targetX,
            duration: durationMs,
            ease: "Sine.easeOut",
            onUpdate: () => {
                this._fixedWorldX = state.x;
            },
            onComplete: () => {
                this._fixedWorldX = targetX;
                this._xShiftTween = null;
            },
        });
    }

    /**
     * Move to a specific world X (used for intro run-in before world scroll starts).
     * @param {number} x
     * @param {number} [durationMs]
     * @param {() => void} [onComplete]
     */
    moveToX(x, durationMs = 550, onComplete) {
        if (!Number.isFinite(x)) return;
        const targetX = Math.min(
            this._forwardXClampMax,
            Math.max(this._forwardXClampMin, x)
        );
        if (this._xShiftTween) {
            this._xShiftTween.stop();
            this._xShiftTween = null;
            if (this._onIntroMoveToXComplete) {
                const prev = this._onIntroMoveToXComplete;
                this._onIntroMoveToXComplete = null;
                prev();
            }
        }
        this._onIntroMoveToXComplete = onComplete ?? null;
        const state = { x: this._fixedWorldX };
        this._xShiftTween = this.scene.tweens.add({
            targets: state,
            x: targetX,
            duration: durationMs,
            ease: "Sine.easeOut",
            onUpdate: () => {
                this._fixedWorldX = state.x;
            },
            onComplete: () => {
                this._fixedWorldX = targetX;
                this._xShiftTween = null;
                if (this._onIntroMoveToXComplete) {
                    const cb = this._onIntroMoveToXComplete;
                    this._onIntroMoveToXComplete = null;
                    cb();
                }
            },
        });
    }

    jumpForward() {
        if (!this.sprite?.body) return;
        if (!this.sprite.body.blocked.down && !this.sprite.body.touching.down) return;
        // Cancel any active slide visual so run anim resumes cleanly after landing
        this._clearSlideVisualTimer();
        this._restoreRunAnim();
        this._moveForward(190, 260);
        this.sprite.setVelocityY(-1020);
        this._jumpInProgress = true;
        this._hasLeftGround = false;
        this.sprite.anims?.pause();
    }

    slideForwardDown() {
        if (!this.sprite?.body) return;
        // Only allow sliding when grounded — not while airborne
        if (!this.sprite.body.blocked.down && !this.sprite.body.touching.down) return;
        this._clearSlideVisualTimer();

        // Stop the run animation first, then swap to the slide frame at half size
        this.sprite.anims?.stop();
        this.sprite.setTexture(assets.character_slide);
        this.sprite.setScale(this._baseScale * 0.5);
        this._reapplyFixedBody(0.5); // half height from top, bottom stays on platform

        // Visual-only downward shift. We track the world-pixel amount so
        // _restoreRunAnim can correct both sprite.y and body.y precisely,
        // preventing the body from ending up below the platform on restore.
        const VISUAL_DOWN_PX = 30;
        this._slideVisualOffsetPx = VISUAL_DOWN_PX;
        this.sprite.body.offset.y -= VISUAL_DOWN_PX / this.sprite.scaleY;
        this._moveForward(120, 220);
        this.sprite.setVelocityY(760);

        const SLIDE_VISUAL_MS = 800;
        this._slideVisualTimer = this.scene.time.delayedCall(SLIDE_VISUAL_MS, () => {
            this._slideVisualTimer = null;
            this._restoreRunAnim();
        });
    }

    destroy() {
        this.scene.events.off("postupdate", this._onPostUpdate);
        this._clearSlideVisualTimer();
        if (this._hitFlashTween) {
            this._hitFlashTween.destroy?.();
            this._hitFlashTween = null;
        }
        this._xShiftTween?.stop();
        this._xShiftTween = null;
        this._onIntroMoveToXComplete = null;
        this._shieldGlowTween?.stop();
        this._shieldGlowTween = null;
        if (this._shieldGlow) {
            this._shieldGlow.destroy();
            this._shieldGlow = null;
        }
        this._shieldActive = false;
        if (this.sprite) {
            this.sprite.destroy();
            this.sprite = null;
        }
    }
}
