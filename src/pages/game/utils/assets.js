import logo from '../../../assets/images/logo.png';
import full_bg from '../../../assets/images/Full-BG.png';
import gameStartBg from '../../../assets/images/home/Game-Start-BG.png';
import gameLogo from '../../../assets/images/home/Game-Logo.png';
import spaceButton from '../../../assets/images/home/Space-Button.png';
import characterSlide from '../../../assets/images/slide.png';
import gameOverBg from '../../../assets/images/gameover/Game-Over-Bg.png';
import gameOverTitle from '../../../assets/images/gameover/Game-Over-Tit.png';
import scoreUiPop from '../../../assets/images/gameover/Score-Ui-Pop.png';
import trophyIcon from '../../../assets/images/gameover/Trophy-Icon.png';
import gameOverSpaceBtn from '../../../assets/images/gameover/Space-Button.png';
import escButton from '../../../assets/images/gameover/ESC-Button.png';
import scoreLine from '../../../assets/images/gameover/Line.png';
import platform from '../../../assets/images/Platform.png';
import gapLeft from '../../../assets/images/Gap-Left.png';
import gapCenter from '../../../assets/images/Gap-Center.png';
import gapRight from '../../../assets/images/Gap-Right.png';
import shield from '../../../assets/images/shield.png';
import fakeAd from '../../../assets/images/fake-ad.png';
import spamEmail from '../../../assets/images/spam-email.png';
import greenGlow from '../../../assets/images/Green-Glow.png';
import hudShield from '../../../assets/images/Level-Progress.png';
import hudBarBase from '../../../assets/images/Loading-Bar-Base.png';
import hudBarFill from '../../../assets/images/Loading-Green.png';
import scoreBase from '../../../assets/images/score-base.png';

/** Individual PNGs in `src/assets/images/character/` (e.g. `1.png` … `15.png`), sorted by number. */
const characterFrameModules = import.meta.glob(
    '../../../assets/images/character/*.png',
    { eager: true }
);

const characterRunImageEntries = Object.keys(characterFrameModules)
    .sort((a, b) => {
        const na = parseInt(/(\d+)\.png$/i.exec(a)?.[1] ?? '0', 10);
        const nb = parseInt(/(\d+)\.png$/i.exec(b)?.[1] ?? '0', 10);
        return na - nb;
    })
    .map((absPath, index) => ({
        key: `character_run_${index}`,
        path: characterFrameModules[absPath].default,
    }));

/** Source art size for run frames (used for physics / scale). */
export const CHARACTER_RUN_FRAME = Object.freeze({ width: 512, height: 512 });

/** How many run frames were discovered (must match loaded `character_run_*` keys). */
export const CHARACTER_RUN_FRAME_COUNT = characterRunImageEntries.length;

/** Texture key for frame 0 — use for `physics.add.sprite(..., key)`. */
export const CHARACTER_RUN_TEXTURE_KEY =
    characterRunImageEntries.length > 0 ? characterRunImageEntries[0].key : 'character_run_0';

//* Add the path to the assets object.
const assetPaths = Object.freeze({
    images: [
        { key: 'logo', path: logo },
        { key: 'full_bg', path: full_bg },
        { key: 'game_start_bg', path: gameStartBg },
        // game_logo is pre-loaded in Boot so it is available during Preload
        { key: 'space_button', path: spaceButton },
        { key: 'platform', path: platform },
        { key: 'gap_left', path: gapLeft },
        { key: 'gap_center', path: gapCenter },
        { key: 'gap_right', path: gapRight },
        { key: 'powerup_shield', path: shield },
        { key: 'threat_fake_ad', path: fakeAd },
        { key: 'threat_spam_email', path: spamEmail },
        { key: 'shield_glow', path: greenGlow },
        { key: 'hud_health_shield', path: hudShield },
        { key: 'hud_bar_base', path: hudBarBase },
        { key: 'hud_bar_fill', path: hudBarFill },
        { key: 'hud_score_base', path: scoreBase },
        { key: 'character_slide', path: characterSlide },
        { key: 'gameover_bg', path: gameOverBg },
        { key: 'gameover_title', path: gameOverTitle },
        { key: 'gameover_score_pop', path: scoreUiPop },
        { key: 'gameover_trophy', path: trophyIcon },
        { key: 'gameover_space_btn', path: gameOverSpaceBtn },
        { key: 'gameover_esc_btn', path: escButton },
        { key: 'gameover_line', path: scoreLine },
        ...characterRunImageEntries,
    ],
    spritesheets: Object.freeze([]),
    sounds: [

    ]
});

//!------ DO NOT FORGET TO ADD THE KEY TO THE ASSETS OBJECT ------//

//* Add the key to the assets object
const assets = Object.freeze({
    logo: 'logo',
    full_bg: 'full_bg',
    game_start_bg: 'game_start_bg',
    game_logo: 'game_logo',
    space_button: 'space_button',
    platform: 'platform',
    gap_left: 'gap_left',
    gap_center: 'gap_center',
    gap_right: 'gap_right',
    powerup_shield: 'powerup_shield',
    threat_fake_ad: 'threat_fake_ad',
    threat_spam_email: 'threat_spam_email',
    shield_glow: 'shield_glow',
    hud_health_shield: 'hud_health_shield',
    hud_bar_base: 'hud_bar_base',
    hud_bar_fill: 'hud_bar_fill',
    hud_score_base: 'hud_score_base',
    character_slide: 'character_slide',
    gameover_bg: 'gameover_bg',
    gameover_title: 'gameover_title',
    gameover_score_pop: 'gameover_score_pop',
    gameover_trophy: 'gameover_trophy',
    gameover_space_btn: 'gameover_space_btn',
    gameover_esc_btn: 'gameover_esc_btn',
    gameover_line: 'gameover_line',
    /** First run frame; full strip uses `character_run_0` … `character_run_{N-1}`. */
    character_run: CHARACTER_RUN_TEXTURE_KEY,
});

export { assets, assetPaths };
