const width = 1920;
const height = 1080;
/** Native pixel size of `Full-BG` (looping layer tiles horizontally at this width). */
const backgroundTextureWidth = 3840;
const backgroundTextureHeight = 1080;
const commonFont = 'Arial';
const config = Object.freeze({
    width: width,
    height: height,
    backgroundTextureWidth: backgroundTextureWidth,
    backgroundTextureHeight: backgroundTextureHeight,
    centerX: width / 2,
    centerY: height / 2,
    title: 'Shield Runner',
    version: 1.0,
    scale: 1,
    fonts: {
        text: commonFont
    },
});

export default config;