import Phaser from 'phaser';
import config from '../../utils/config.js';

export default class Info extends Phaser.GameObjects.Container {
    constructor(scene, x = 0, y = 0) {
        super(scene, x, y);
        scene.add.existing(this);
        this.setDepth(1500);
        this.setVisible(false);
        this.setScrollFactor(0);

        const overlay = scene.add.rectangle(0, 0, config.width + 8, config.height + 8, 0x000011, 0.62);
        overlay.setInteractive({ useHandCursor: true });
        overlay.on('pointerdown', () => this.close());
        this.add(overlay);

        const w = 900;
        const h = 920;
        const panel = scene.add.rectangle(0, 0, w, h, 0x12172a, 0.96);
        panel.setStrokeStyle(5, 0x56c8ff, 0.85);
        panel.setInteractive({ useHandCursor: true });
        panel.on('pointerdown', (p) => p.event.stopPropagation());
        this.add(panel);

        const title = scene.add.text(0, -h / 2 + 70, 'How to play', {
            fontSize: 48,
            color: '#56c8ff',
            align: 'center',
            fontFamily: config.fonts.text,
            fontStyle: 'bold',
        }).setOrigin(0.5);
        this.add(title);

        const lines = [
            'Your runner moves forward automatically through the cyber world.',
            'Tap the upper half of the screen to JUMP over ground threats.',
            'Tap the lower half to SLIDE under hanging barriers.',
            'Collect safe pickups to boost your shield; avoid harmful ones.',
            'When a choice pops up, pick the safest action to score and heal.',
            'The game ends if your shield reaches zero.',
        ];
        let py = -h / 2 + 150;
        lines.forEach((text, index) => {
            const style = {
                fontSize: 34,
                color: '#e8ecff',
                align: 'left',
                fontFamily: config.fonts.text,
                lineSpacing: 10,
                wordWrap: { width: w - 120 },
            };
            const bullet = scene.add.text(-w / 2 + 55, py + index * 102, '●', {
                ...style,
                fontSize: 28,
                color: '#ffc956',
            }).setOrigin(0, 0);
            const message = scene.add.text(-w / 2 + 100, py + index * 102, text, style).setOrigin(0, 0);
            this.add(bullet);
            this.add(message);
        });

        const hint = scene.add.text(0, h / 2 - 70, 'Tap anywhere to close', {
            fontFamily: config.fonts.text,
            fontSize: '32px',
            color: '#88aacc',
        }).setOrigin(0.5);
        this.add(hint);
    }

    open() {
        this.setVisible(true);
        this.setScale(0.92);
        this.scene.tweens.add({
            targets: this,
            scaleX: 1,
            scaleY: 1,
            duration: 220,
            ease: 'Back.easeOut',
        });
    }

    close() {
        this.setVisible(false);
    }
}
