import Phaser from "phaser";
import InfinitePlatformRoad from "../components/InfinitePlatformRoad.js";
import LoopingBackground from "../components/LoopingBackground.js";
import Player from "../components/Player.js";
import GameManager from "../scripts/GameManager.js";
import SoundManager from "../scripts/SoundManager.js";
import config from "../utils/config.js";
import { assets } from "../utils/assets.js";

/** Change player health by these percentage points (max health = 100). */
const THREAT_DAMAGE_PERCENT = 12;
/** Shield aura lifespan (ms) granted by each shield pickup. */
const SHIELD_DURATION_MS = 8000;
/** ms removed from the shield's lifespan per absorbed threat hit. */
const SHIELD_HIT_COST_MS = 2500;

/** Top-center HUD layout (game-space px). */
const HUD = {
    y: 55,
    iconSize: 80,
    barWidth: 560,
    barHeight: 44,
    /** Positive value pushes the shield icon to the right so it overlaps the bar. */
    shieldOverlap: 24,
    /** Inner padding from the bar's right edge to the percent label. */
    percentRightPadding: 14,
    percentFontSize: 20,
    /** Inset of the green fill inside the dark base (each side, px). */
    fillInset: 3,
    /** Corner radius for the green fill (px). Smaller = sharper, larger = pill-shaped. */
    fillCornerRadius: 7,
    /** Fill color (lime green pill). */
    fillColorTop: 0xbfee36,
    fillColorBottom: 0x86c216,
    depth: 100,
    /** Score panel below the progress bar. */
    scorePanel: {
        /** Background pill sits only behind the "SCORE" label. */
        bgWidth: 130,
        bgHeight: 50,
        /** Gap from bottom edge of progress bar to center of label background. */
        gapY: 40,
        labelFontSize: 24,
        valueFontSize: 40,
        /** Gap from bottom edge of label background to center of score number. */
        valueGapY: 35,
    },
};

class Level extends Phaser.Scene {
    constructor() {
        super({ key: 'Level' });
    }
    editorCreate() {

    }

    _teardownPlayfield() {
        if (this._introScrollTimer) {
            this.time.removeEvent(this._introScrollTimer);
            this._introScrollTimer = null;
        }
        this._itemPickupOverlaps?.forEach((o) => o.destroy());
        this._itemPickupOverlaps = null;
        this.player?.destroy();
        this.player = null;
        this.platformRoad?.destroy();
        this.platformRoad = null;
        this.loopingBackground?.destroy();
        this.loopingBackground = null;
    }

    _beginWorldScroll() {
        if (!this.loopingBackground || this._worldScrollStarted) return;
        this._worldScrollStarted = true;
        this.loopingBackground.speed = this._desiredWorldScrollSpeed;
    }

    _setupPlayfield() {
        const worldScrollSpeed = 6.0;
        const introRunMs = 950;
        const playerStartX = config.width * 0.1;
        const playerRunAnchorX = config.width * 0.32;

        this._desiredWorldScrollSpeed = worldScrollSpeed;
        this._worldScrollStarted = false;

        this.loopingBackground = new LoopingBackground(this, assets.full_bg, 0);

        const platformBaseY = config.height - 240;
        const segmentHeight = 480;
        const physicsInsetTop = 72;
        const walkSurfaceY = platformBaseY - segmentHeight / 2 + physicsInsetTop;

        this.platformRoad = new InfinitePlatformRoad(this, {
            y: platformBaseY,
            textureKeys: [
                assets.platform,
                {
                    gapStrip: [
                        assets.gap_left,
                        assets.gap_center,
                        assets.gap_right,
                    ],
                    offsetY: 4,
                },
            ],
            segmentWidth: 800,
            segmentHeight,
            physicsInsetTop,
            gapStartDelayMs: 30000,
            itemsStartDelayMs: 6000,
            elevationOptions: [0],
            extraSegments: 14,
            items: {
                spawnChance: 0.5,
                /** Exact ratio: 5 threats for every 1 shield (shuffled bag). */
                threatsPerPowerup: 5,
                powerupWeight: 0.45,
                offsetYAbovePlatform: 70,
                powerupOffsetYRange: [60, 150],
                /** Two fixed heights only (low lane / high lane), chosen at random. */
                threatOffsetYLanes: [5, 125],
                displayWidth: 96,
                displayHeight: 96,
                /** Tighter hitbox than the sprite art (fraction of display size). */
                bodyScale: 0.6,
                jitterX: [-90, 90],
                depthOffset: 2,
                powerupKeys: [assets.powerup_shield],
                threatKeys: [assets.threat_fake_ad, assets.threat_spam_email],
            },
        });

        this.player = new Player(this, playerStartX, walkSurfaceY, {
            platformGroup: this.platformRoad.staticGroup,
            textureKey: assets.character_run,
            displayHeight: 210,
            forwardXClampMax: config.width * 0.24,
            maxHealth: 100,
        });
        this.player.moveToX(playerRunAnchorX, introRunMs, () => {
            this._beginWorldScroll();
        });
        this._introScrollTimer = this.time.delayedCall(introRunMs, () => {
            this._beginWorldScroll();
        });

        this._setupItemPickupOverlaps();
    }

    _setupItemPickupOverlaps() {
        this._itemPickupOverlaps?.forEach((o) => o.destroy());
        this._itemPickupOverlaps = [];

        const road = this.platformRoad;
        const sprite = this.player?.sprite;
        if (!road?.powerupGroup || !road?.threatGroup || !sprite) return;

        const onPowerup = (a, b) => {
            const item = a === sprite ? b : b === sprite ? a : null;
            if (!item?.active) return;
            road.removeCollectedItem(item);
            this.player?.activateShield(SHIELD_DURATION_MS);
        };

        const onThreat = (a, b) => {
            const item = a === sprite ? b : b === sprite ? a : null;
            if (!item?.active) return;
            road.removeCollectedItem(item);
            if (this.player?.isShieldActive()) {
                this.player.consumeShieldHit(SHIELD_HIT_COST_MS);
            } else {
                this.player?.takeDamage(THREAT_DAMAGE_PERCENT);
            }
        };

        this._itemPickupOverlaps.push(
            this.physics.add.overlap(sprite, road.powerupGroup, onPowerup)
        );
        this._itemPickupOverlaps.push(
            this.physics.add.overlap(sprite, road.threatGroup, onThreat)
        );
    }

    _buildHud() {
        if (this._hud) return;

        /** Shield overlaps the bar; only the non-overlapping part contributes to total width. */
        const shieldVisibleWidth = HUD.iconSize - HUD.shieldOverlap;
        const total = shieldVisibleWidth + HUD.barWidth;
        const container = this.add.container(
            config.centerX - total / 2,
            HUD.y
        );
        container.setDepth(HUD.depth);
        container.setScrollFactor?.(0);

        const barX = shieldVisibleWidth;

        const barBase = this.add
            .image(barX, 0, assets.hud_bar_base)
            .setOrigin(0, 0.5)
            .setDisplaySize(HUD.barWidth, HUD.barHeight);

        /** Procedural rounded-rect fill (curves on both ends regardless of current width). */
        const barFill = this.add.graphics();

        /** Place the shield icon on top of the bar's left edge so it appears attached. */
        const shieldIcon = this.add
            .image(barX, 0, assets.hud_health_shield)
            .setDisplaySize(HUD.iconSize, HUD.iconSize);

        const percentText = this.add
            .text(
                barX + HUD.barWidth - HUD.percentRightPadding,
                0,
                "100 %",
                {
                    fontFamily: config.fonts.text,
                    fontSize: `${HUD.percentFontSize}px`,
                    color: "#ffffff",
                    fontStyle: "bold",
                }
            )
            .setOrigin(1, 0.5);

        container.add([barBase, barFill, percentText, shieldIcon]);

        /** Score panel — centered below the progress bar. */
        const sp = HUD.scorePanel;
        /** Y of the bar's bottom edge inside the container (container origin is at bar center). */
        const barBottomY = HUD.barHeight / 2;
        /** Center Y of the gray "SCORE" label background. */
        const labelBgY = barBottomY + sp.gapY;
        /** Horizontal center aligned with the bar. */
        const scorePanelX = barX + HUD.barWidth / 2;

        /** Gray background only behind the "SCORE" label. */
        const scoreBg = this.add
            .image(scorePanelX, labelBgY, assets.hud_score_base)
            .setDisplaySize(sp.bgWidth, sp.bgHeight);

        const scoreLabel = this.add
            .text(scorePanelX, labelBgY, "SCORE", {
                fontFamily: config.fonts.text,
                fontSize: `${sp.labelFontSize}px`,
                color: "#aaddff",
                fontStyle: "bold",
            })
            .setOrigin(0.5, 0.5);

        /** Score number sits below the background, with no background behind it. */
        const scoreValue = this.add
            .text(scorePanelX, labelBgY + sp.bgHeight / 2 + sp.valueGapY, "0", {
                fontFamily: config.fonts.text,
                fontSize: `${sp.valueFontSize}px`,
                color: "#ffffff",
                fontStyle: "bold",
            })
            .setOrigin(0.5, 0.5)
            .setAlpha(0.45);

        container.add([scoreBg, scoreLabel, scoreValue]);

        this._hud = { container, shieldIcon, barBase, barFill, percentText, barX, scoreValue };

        const initial = this.game.registry.get("playerHealth");
        this._setHudHealth(initial?.percent ?? 100);

        const initialScore = this.game.registry.get("mcqScore") ?? 0;
        scoreValue.setText(String(initialScore));

        this._onHealthRegistryChanged = (_parent, value) => {
            this._setHudHealth(value?.percent ?? 0);
        };
        this.game.registry.events.on(
            "changedata-playerHealth",
            this._onHealthRegistryChanged
        );

        this._onScoreRegistryChanged = (_parent, value) => {
            this._animateScoreTo(value ?? 0);
        };
        this.game.registry.events.on(
            "changedata-mcqScore",
            this._onScoreRegistryChanged
        );
    }

    _redrawHealthFill(displayPct) {
        if (!this._hud) return;
        const { barFill, barX } = this._hud;
        const innerWidth = HUD.barWidth - HUD.fillInset * 2;
        const innerHeight = HUD.barHeight - HUD.fillInset * 2;
        const fillWidth = Math.max(0, (innerWidth * displayPct) / 100);
        const radius = Math.min(HUD.fillCornerRadius, innerHeight / 2, fillWidth / 2);

        barFill.clear();
        if (fillWidth > 0) {
            barFill.fillGradientStyle(
                HUD.fillColorTop,
                HUD.fillColorTop,
                HUD.fillColorBottom,
                HUD.fillColorBottom,
                1
            );
            barFill.fillRoundedRect(
                barX + HUD.fillInset,
                -innerHeight / 2,
                fillWidth,
                innerHeight,
                radius
            );
        }
    }

    _setHudHealth(percent) {
        if (!this._hud) return;
        const targetPct = Math.max(0, Math.min(100, percent));
        const { percentText } = this._hud;

        percentText.setText(`${Math.round(targetPct)} %`);

        if (this._healthTween) {
            this._healthTween.stop();
            this._healthTween = null;
        }

        const proxy = { pct: this._hud.currentPct ?? targetPct };
        this._hud.currentPct = proxy.pct;

        this._healthTween = this.tweens.add({
            targets: proxy,
            pct: targetPct,
            duration: 600,
            ease: "Cubic.easeOut",
            onUpdate: () => {
                this._hud.currentPct = proxy.pct;
                this._redrawHealthFill(proxy.pct);
                percentText.setText(`${Math.round(proxy.pct)} %`);
            },
            onComplete: () => {
                this._hud.currentPct = targetPct;
                this._healthTween = null;
            },
        });
    }

    _animateScoreTo(targetScore) {
        if (!this._hud?.scoreValue) return;
        const target = Math.round(targetScore);

        if (this._scoreTween) {
            this._scoreTween.stop();
            this._scoreTween = null;
        }

        const scoreValue = this._hud.scoreValue;
        const proxy = { val: this._hud.currentScore ?? target };
        this._hud.currentScore = proxy.val;

        // Turn green while counting up
        scoreValue.setColor("#00ff88");

        this._scoreTween = this.tweens.add({
            targets: proxy,
            val: target,
            duration: 2000,
            ease: "Cubic.easeOut",
            onUpdate: () => {
                this._hud.currentScore = proxy.val;
                scoreValue.setText(String(Math.round(proxy.val)));
            },
            onComplete: () => {
                this._hud.currentScore = target;
                scoreValue.setText(String(target));
                this._scoreTween = null;
                // Return to white once counting finishes
                scoreValue.setColor("#ffffff");
            },
        });
    }

    _destroyHud() {
        if (this._healthTween) {
            this._healthTween.stop();
            this._healthTween = null;
        }
        if (this._scoreTween) {
            this._scoreTween.stop();
            this._scoreTween = null;
        }
        if (this._onHealthRegistryChanged) {
            this.game.registry.events.off(
                "changedata-playerHealth",
                this._onHealthRegistryChanged
            );
            this._onHealthRegistryChanged = null;
        }
        if (this._onScoreRegistryChanged) {
            this.game.registry.events.off(
                "changedata-mcqScore",
                this._onScoreRegistryChanged
            );
            this._onScoreRegistryChanged = null;
        }
        this._hud?.container?.destroy(true);
        this._hud = null;
    }

    _restartPlayfieldFromOutOfBounds() {
        if (this._isRestarting) return;
        this._isRestarting = true;
        this.time.delayedCall(0, () => {
            this._teardownPlayfield();
            this._setupPlayfield();
            this._isRestarting = false;
        });
    }

    // ─── Home screen ────────────────────────────────────────────────────────────

    _buildHomeScreen() {
        const LOGO_Y = 430;
        const PROMPT_Y = 860;
        const PROMPT_GAP = 30;
        const BTN_W = 220;

        const container = this.add.container(0, 0);
        container.setDepth(1000);

        // Background
        const bg = this.add.image(config.centerX, config.centerY, assets.game_start_bg);
        const bgScaleX = config.width / bg.width;
        const bgScaleY = config.height / bg.height;
        bg.setScale(Math.max(bgScaleX, bgScaleY));

        // Logo
        const logo = this.add.image(config.centerX, LOGO_Y, assets.game_logo);
        const maxLogoW = config.width * 0.55;
        if (logo.width > maxLogoW) logo.setScale(maxLogoW / logo.width);

        // PRESS [space button] TO START
        const spaceBtn = this.add.image(0, 0, assets.space_button);
        const btnScale = BTN_W / spaceBtn.width;
        spaceBtn.setScale(btnScale);
        const btnHalfW = (spaceBtn.width * btnScale) / 2;

        const textStyle = {
            fontFamily: "Arial Black, Arial, sans-serif",
            fontSize: "44px",
            fontStyle: "bold",
            color: "#d4f040",
            stroke: "#1a2200",
            strokeThickness: 6,
        };
        const pressText = this.add.text(0, 0, "PRESS", textStyle).setOrigin(1, 0.5);
        const startText = this.add.text(0, 0, "TO START", textStyle).setOrigin(0, 0.5);

        const totalW = pressText.width + PROMPT_GAP + BTN_W + PROMPT_GAP + startText.width;
        const groupLeft = config.centerX - totalW / 2;
        pressText.setPosition(groupLeft + pressText.width, PROMPT_Y);
        spaceBtn.setPosition(groupLeft + pressText.width + PROMPT_GAP + btnHalfW, PROMPT_Y);
        startText.setPosition(groupLeft + pressText.width + PROMPT_GAP + BTN_W + PROMPT_GAP, PROMPT_Y);

        container.add([bg, logo, pressText, spaceBtn, startText]);
        this._homeContainer = container;

        // Pulse tween on the prompt row
        this._homePulseTween = this.tweens.add({
            targets: [pressText, spaceBtn, startText],
            alpha: { from: 1, to: 0.35 },
            yoyo: true,
            repeat: -1,
            duration: 700,
            ease: "Sine.easeInOut",
        });

        // Input: SPACE key or any pointer tap → start game
        this._homeSpaceKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
        this._homeSpaceKey.once("down", () => this._dismissHomeScreen());

        this._homePointerCb = () => this._dismissHomeScreen();
        this.input.on("pointerdown", this._homePointerCb);
    }

    _cleanupHomeScreen() {
        if (this._homePulseTween) {
            this._homePulseTween.stop();
            this._homePulseTween = null;
        }
        if (this._homeSpaceKey) {
            this._homeSpaceKey.removeAllListeners();
            this._homeSpaceKey = null;
        }
        if (this._homePointerCb) {
            this.input.off("pointerdown", this._homePointerCb);
            this._homePointerCb = null;
        }
        if (this._homeContainer) {
            this._homeContainer.destroy(true);
            this._homeContainer = null;
        }
    }

    _dismissHomeScreen() {
        if (!this._homeContainer) return; // guard against double-fire
        this._cleanupHomeScreen();
        this._startGameplay();
    }

    // ─── Game Over screen ────────────────────────────────────────────────────

    _buildGameOverScreen(finalScore) {
        const CX = config.centerX;
        const CY = config.centerY;
        const TITLE_Y = 300;
        const SCORE_POP_Y = 650;
        const LINE_Y = 720;
        const PROMPT_Y = 850;
        const PROMPT_GAP = 50;
        const BTN_W = 260;
        const ESC_BTN_W = 70;
        const ESC_Y = 1020;
        const ESC_RIGHT_X = config.width - 30;

        const container = this.add.container(0, 0);
        container.setDepth(1000);

        // Background
        const bg = this.add.image(CX, CY, assets.gameover_bg);
        const bgScaleX = config.width / bg.width;
        const bgScaleY = config.height / bg.height;
        bg.setScale(Math.max(bgScaleX, bgScaleY));

        // "GAME OVER" title banner
        const title = this.add.image(CX, TITLE_Y, assets.gameover_title);
        const maxTitleW = config.width * 0.48;
        if (title.width > maxTitleW) title.setScale(maxTitleW / title.width);

        // Score popup background pill
        const scorePop = this.add.image(CX, SCORE_POP_Y, assets.gameover_score_pop);
        const scorePopW = config.width * 0.46;
        scorePop.setDisplaySize(scorePopW, scorePopW * (scorePop.height / scorePop.width) * 0.55);

        // Trophy icon
        const TROPHY_SIZE = 90;
        const trophy = this.add.image(0, 0, assets.gameover_trophy).setDisplaySize(TROPHY_SIZE, TROPHY_SIZE);

        // "SCORE" label
        const scoreLabel = this.add.text(0, 0, "SCORE", {
            fontFamily: "Arial Black, Arial, sans-serif",
            fontSize: "44px",
            fontStyle: "bold",
            color: "#ffffff",
        }).setOrigin(0, 0.5);

        // Score value (yellow, bold)
        const scoreVal = this.add.text(0, 0, String(finalScore), {
            fontFamily: "Arial Black, Arial, sans-serif",
            fontSize: "52px",
            fontStyle: "bold",
            color: "#f5c518",
        }).setOrigin(0, 0.5);

        // Layout: trophy + "SCORE" + value, horizontally centered inside the pill
        const rowGap = 24;
        const rowW = TROPHY_SIZE + rowGap + scoreLabel.width + rowGap * 2 + scoreVal.width;
        const rowLeft = CX - rowW / 2;
        trophy.setPosition(rowLeft + TROPHY_SIZE / 2, SCORE_POP_Y);
        scoreLabel.setPosition(rowLeft + TROPHY_SIZE + rowGap, SCORE_POP_Y);
        scoreVal.setPosition(rowLeft + TROPHY_SIZE + rowGap + scoreLabel.width + rowGap * 2, SCORE_POP_Y);

        // Separator line
        const line = this.add.image(CX, LINE_Y, assets.gameover_line);
        const lineW = config.width * 0.38;
        line.setDisplaySize(lineW, line.height * (lineW / line.width));

        // "PRESS [SPACE] TO RETRY" row
        const spaceBtn = this.add.image(0, 0, assets.gameover_space_btn);
        const btnScale = BTN_W / spaceBtn.width;
        spaceBtn.setScale(btnScale);
        const btnHalfW = (spaceBtn.width * btnScale) / 2;

        const textStyle = {
            fontFamily: "Arial Black, Arial, sans-serif",
            fontSize: "44px",
            fontStyle: "bold",
            color: "#d4f040",
            stroke: "#1a2200",
            strokeThickness: 6,
        };
        const pressText = this.add.text(0, 0, "PRESS", textStyle).setOrigin(1, 0.5);
        const retryText = this.add.text(0, 0, "TO RETRY", textStyle).setOrigin(0, 0.5);

        const totalW = pressText.width + PROMPT_GAP + BTN_W + PROMPT_GAP + retryText.width;
        const groupLeft = CX - totalW / 2;
        pressText.setPosition(groupLeft + pressText.width, PROMPT_Y);
        spaceBtn.setPosition(groupLeft + pressText.width + PROMPT_GAP + btnHalfW, PROMPT_Y);
        retryText.setPosition(groupLeft + pressText.width + PROMPT_GAP + BTN_W + PROMPT_GAP, PROMPT_Y);

        // "PRESS [ESC] TO EXIT" — bottom-right corner
        const escBtn = this.add.image(0, 0, assets.gameover_esc_btn);
        const escScale = ESC_BTN_W / escBtn.width;
        escBtn.setScale(escScale);
        const escBtnHalfW = (escBtn.width * escScale) / 2;

        const escStyle = {
            fontFamily: "Arial Black, Arial, sans-serif",
            fontSize: "22px",
            fontStyle: "bold",
            color: "#ffffff",
            stroke: "#000000",
            strokeThickness: 4,
        };
        const escPressText = this.add.text(0, 0, "PRESS", escStyle).setOrigin(1, 0.5);
        const escExitText = this.add.text(0, 0, "TO EXIT", escStyle).setOrigin(0, 0.5);

        const escGap = 16;
        // right-align the whole group to ESC_RIGHT_X
        const escRowW = escPressText.width + escGap + ESC_BTN_W + escGap + escExitText.width;
        const escLeft = ESC_RIGHT_X - escRowW;
        escPressText.setPosition(escLeft + escPressText.width, ESC_Y);
        escBtn.setPosition(escLeft + escPressText.width + escGap + escBtnHalfW, ESC_Y);
        escExitText.setPosition(escLeft + escPressText.width + escGap + ESC_BTN_W + escGap, ESC_Y);

        container.add([
            bg, title,
            scorePop, trophy, scoreLabel, scoreVal,
            line,
            pressText, spaceBtn, retryText,
            escPressText, escBtn, escExitText,
        ]);
        this._gameOverContainer = container;

        // Pulse tween on the retry prompt
        this._gameOverPulseTween = this.tweens.add({
            targets: [pressText, spaceBtn, retryText],
            alpha: { from: 1, to: 0.35 },
            yoyo: true,
            repeat: -1,
            duration: 700,
            ease: "Sine.easeInOut",
        });

        // Input: SPACE → retry, ESC → back to home
        this._gameOverSpaceKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
        this._gameOverSpaceKey.once("down", () => this._retryFromGameOver());

        this._gameOverEscKey = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.ESC);
        this._gameOverEscKey.once("down", () => this._exitFromGameOver());
    }

    _cleanupGameOverScreen() {
        if (this._gameOverPulseTween) {
            this._gameOverPulseTween.stop();
            this._gameOverPulseTween = null;
        }
        if (this._gameOverSpaceKey) {
            this._gameOverSpaceKey.removeAllListeners();
            this._gameOverSpaceKey = null;
        }
        if (this._gameOverEscKey) {
            this._gameOverEscKey.removeAllListeners();
            this._gameOverEscKey = null;
        }
        if (this._gameOverContainer) {
            this._gameOverContainer.destroy(true);
            this._gameOverContainer = null;
        }
    }

    _showGameOver() {
        if (this._gameOverContainer) return; // guard double-fire
        const finalScore = Math.round(this.game.registry.get("mcqScore") ?? 0);

        // Dismiss any open MCQ popup and cancel its pending timer
        const stopMcq = this.game.registry.get("mcqStop");
        if (typeof stopMcq === "function") stopMcq();

        // Detach gameplay listeners so they don't accumulate on retry
        if (this._onPlayerDied) {
            this.events.off("player-died", this._onPlayerDied);
            this._onPlayerDied = null;
        }
        if (this._onUpKeyDown) {
            this.input.keyboard.off("keydown-UP", this._onUpKeyDown);
            this._onUpKeyDown = null;
        }
        if (this._onDownKeyDown) {
            this.input.keyboard.off("keydown-DOWN", this._onDownKeyDown);
            this._onDownKeyDown = null;
        }
        if (this._onUpdate) {
            this.events.off(Phaser.Scenes.Events.UPDATE, this._onUpdate);
            this._onUpdate = null;
        }

        this._destroyHud();
        this._teardownPlayfield();

        this._buildGameOverScreen(finalScore);
    }

    _retryFromGameOver() {
        if (!this._gameOverContainer) return;
        this._cleanupGameOverScreen();
        // Reset score & health in registry
        this.game.registry.set("mcqScore", 0);
        this._startGameplay();
    }

    _exitFromGameOver() {
        if (!this._gameOverContainer) return;
        this._cleanupGameOverScreen();
        this.game.registry.set("mcqScore", 0);
        this._buildHomeScreen();
    }

    // ─── Gameplay bootstrap (called after home screen is dismissed) ──────────

    _startGameplay() {
        this._setupPlayfield();
        this._buildHud();

        this._onPlayerDied = () => { this._showGameOver(); };
        this.events.on("player-died", this._onPlayerDied);

        this._onUpKeyDown   = (e) => { if (!e.repeat) this.player?.jumpForward(); };
        this._onDownKeyDown = (e) => { if (!e.repeat) this.player?.slideForwardDown(); };
        this.input.keyboard.on("keydown-UP",   this._onUpKeyDown);
        this.input.keyboard.on("keydown-DOWN", this._onDownKeyDown);

        this._onUpdate = () => {
            const sprite = this.player?.sprite;
            if (!sprite || this._isRestarting) return;
            if (sprite.y > this._outOfBoundsY) {
                this._showGameOver();
            }
        };
        this.events.on(Phaser.Scenes.Events.UPDATE, this._onUpdate);

        const onMcqReady = this.game.registry.get("mcqOnLevelReady");
        if (typeof onMcqReady === "function") onMcqReady();
    }

    // ─── Lifecycle ───────────────────────────────────────────────────────────

    async create(data) {
        this.editorCreate();
        this.oSoundManager = new SoundManager(this);
        this.oGameManager = new GameManager(this);
        this.oSoundManager.isMusic = data?.isMusic ?? true;
        this.oSoundManager.isSound = data?.isSound ?? true;

        this._isRestarting = false;
        this._outOfBoundsY = config.height + 180;

        // DEBUG: show game over screen immediately for layout testing
        // this._buildGameOverScree n(226);
        this._buildHomeScreen();

        this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
            this._cleanupHomeScreen();
            this._cleanupGameOverScreen();
            if (this._onPlayerDied) this.events.off("player-died", this._onPlayerDied);
            if (this._onUpKeyDown) this.input.keyboard.off("keydown-UP", this._onUpKeyDown);
            if (this._onDownKeyDown) this.input.keyboard.off("keydown-DOWN", this._onDownKeyDown);
            if (this._onUpdate) this.events.off(Phaser.Scenes.Events.UPDATE, this._onUpdate);
            this._destroyHud();
            this._teardownPlayfield();
        });
    }

}
export default Level;
