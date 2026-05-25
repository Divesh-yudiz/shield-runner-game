import Phaser from "phaser";
import { useCallback, useEffect, useRef, useState } from "react";
import Boot from "./scenes/Boot.js";
import Preload from "./scenes/Preload.js";
import Level from "./scenes/Level.js";
import McqPopup from "./components/McqPopup.jsx";
import mcqQuestions from "./data/mcqQuestions.json";
import config from "./utils/config.js";

/** Time between answering an MCQ and the next popup (ms). */
const MCQ_INTERVAL_MS = 20_000;

function GamePlay() {
    const containerRef = useRef(null);
    const gameInstanceRef = useRef(null);
    const mcqTimerRef = useRef(null);
    const scheduleNextMcqRef = useRef(() => { });
    const mcqStopRef = useRef(() => { });
    const mcqEnabledRef = useRef(true);
    const [mcqEnabled, setMcqEnabled] = useState(true);
    const [mcq, setMcq] = useState(null);

    const clearMcqTimer = useCallback(() => {
        if (mcqTimerRef.current != null) {
            clearTimeout(mcqTimerRef.current);
            mcqTimerRef.current = null;
        }
    }, []);

    const pauseLevel = useCallback(() => {
        const game = gameInstanceRef.current;
        if (!game?.scene?.isActive("Level")) return;
        if (!game.scene.isPaused("Level")) {
            game.scene.pause("Level");
        }
    }, []);

    const resumeLevel = useCallback(() => {
        const game = gameInstanceRef.current;
        if (game?.scene?.isPaused("Level")) {
            game.scene.resume("Level");
        }
    }, []);

    const scheduleNextMcq = useCallback(() => {
        clearMcqTimer();
        if (!mcqEnabledRef.current) return;
        const delay = MCQ_INTERVAL_MS;
        mcqTimerRef.current = window.setTimeout(() => {
            mcqTimerRef.current = null;
            if (!mcqEnabledRef.current) return;
            const game = gameInstanceRef.current;
            if (!game?.scene?.isActive("Level")) return;
            if (game.scene.isPaused("Level")) return;
            const pool = mcqQuestions;
            if (!Array.isArray(pool) || pool.length === 0) return;
            const chosen = pool[Math.floor(Math.random() * pool.length)];
            pauseLevel();
            setMcq({ question: chosen.question, options: [...chosen.options], correctIndex: chosen.correctIndex ?? -1 });
        }, delay);
    }, [clearMcqTimer, pauseLevel]);

    scheduleNextMcqRef.current = scheduleNextMcq;

    const stopMcq = useCallback(() => {
        clearMcqTimer();
        setMcq(null);
        resumeLevel();
    }, [clearMcqTimer, resumeLevel]);

    mcqStopRef.current = stopMcq;

    const handleMcqToggle = useCallback(
        (event) => {
            const on = event.target.checked;
            mcqEnabledRef.current = on;
            setMcqEnabled(on);
            if (!on) {
                clearMcqTimer();
            } else {
                scheduleNextMcq();
            }
        },
        [clearMcqTimer, scheduleNextMcq]
    );

    const handleMcqOption = useCallback((selectedIndex) => {
        const game = gameInstanceRef.current;
        if (game && selectedIndex != null) {
            const correctIndex = mcq?.correctIndex ?? -1;
            if (selectedIndex === correctIndex) {
                const prev = game.registry.get("mcqScore") ?? 0;
                game.registry.set("mcqScore", prev + 100);
            }
        }
        setMcq(null);
        resumeLevel();
        scheduleNextMcq();
    }, [resumeLevel, scheduleNextMcq, mcq]);

    useEffect(() => {
        const gameConfig = {
            type: Phaser.AUTO,
            width: config.width,
            height: config.height,
            parent: containerRef.current,
            transparent: true,
            title: config.title,
            physics: {
                default: "arcade",
                arcade: {
                    gravity: { y: 0 },
                    // debug: import.meta.env.DEV,
                    debug: false,
                },
            },
            scale: {
                mode: Phaser.Scale.FIT,
                autoCenter: Phaser.Scale.CENTER_BOTH,
            },
        };

        const game = new Phaser.Game(gameConfig);
        game.registry.set("mcqScore", 0);
        game.registry.set("mcqOnLevelReady", () => {
            scheduleNextMcqRef.current();
        });
        game.registry.set("mcqStop", () => {
            mcqStopRef.current();
        });

        game.scene.add("Boot", Boot, true);
        game.scene.add("Preload", Preload);
        game.scene.add("Level", Level);

        gameInstanceRef.current = game;

        return () => {
            clearMcqTimer();
            if (game.scene?.isPaused("Level")) {
                game.scene.resume("Level");
            }
            game.destroy(true);
            gameInstanceRef.current = null;
        };
    }, [clearMcqTimer]);

    return (
        <div id="game-shell">
            <div id="game-division" ref={containerRef} />
            {mcq ? (
                <McqPopup question={mcq.question} options={mcq.options} correctIndex={mcq.correctIndex} onOptionSelect={handleMcqOption} />
            ) : null}
        </div>
    );
}

export default GamePlay;
