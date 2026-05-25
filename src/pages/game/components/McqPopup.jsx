import { useCallback, useEffect, useRef, useState } from "react";
import "../../../assets/styles/McqPopup.css";
import popBg from "../../../assets/images/pop-bg.png";

const CARD_OUT_NAME = "mcq-card-out";
const TIMER_SECONDS = 5;
/** How long the correct/wrong highlight is visible before the card closes (ms). */
const FEEDBACK_DELAY_MS = 900;

/**
 * Modal MCQ overlay. Parent pauses Phaser while visible.
 * Auto-closes (no score) when the 5-second timer expires.
 */
export default function McqPopup({ question, options, correctIndex, onOptionSelect }) {
  const [closing, setClosing] = useState(false);
  const [timeLeft, setTimeLeft] = useState(TIMER_SECONDS);
  const [selectedIndex, setSelectedIndex] = useState(null);
  const pickedIndexRef = useRef(null);
  const feedbackTimerRef = useRef(null);

  const finishClose = useCallback(() => {
    const idx = pickedIndexRef.current;
    pickedIndexRef.current = null;
    onOptionSelect(idx);
  }, [onOptionSelect]);

  const handleOptionClick = useCallback(
    (index) => {
      if (closing || selectedIndex !== null) return;
      pickedIndexRef.current = index;
      setSelectedIndex(index);
      // Show feedback briefly, then begin the close animation
      feedbackTimerRef.current = window.setTimeout(() => {
        setClosing(true);
      }, FEEDBACK_DELAY_MS);
    },
    [closing, selectedIndex]
  );

  const handleCardAnimationEnd = useCallback(
    (event) => {
      if (!closing || event.animationName !== CARD_OUT_NAME) return;
      finishClose();
    },
    [closing, finishClose]
  );

  /** Countdown timer — auto-closes with null selection when it reaches 0. */
  useEffect(() => {
    if (closing || selectedIndex !== null) return;
    if (timeLeft <= 0) {
      pickedIndexRef.current = null;
      setClosing(true);
      return;
    }
    const id = window.setTimeout(() => setTimeLeft((t) => t - 1), 1000);
    return () => clearTimeout(id);
  }, [timeLeft, closing, selectedIndex]);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    };
  }, []);

  if (!question || !options?.length) return null;

  const timerPercent = (timeLeft / TIMER_SECONDS) * 100;

  return (
    <div
      className={`mcq-overlay ${closing ? "mcq-overlay--closing" : "mcq-overlay--opening"}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="mcq-question-title"
    >
      <div className="mcq-wrapper">
        {/* Card */}
        <div
          className={`mcq-card ${closing ? "mcq-card--closing" : "mcq-card--opening"}`}
          style={{ backgroundImage: `url(${popBg})` }}
          onAnimationEnd={handleCardAnimationEnd}
        >
          <div className="mcq-header">
            <span className="mcq-title">DECISION TIME!</span>
          </div>

          <div className="mcq-body">
            <h2 id="mcq-question-title" className="mcq-question">
              {question}
            </h2>
            <div className="mcq-options">
              {options.map((label, index) => {
                let feedbackClass = "";
                if (selectedIndex !== null) {
                  if (index === correctIndex) feedbackClass = "mcq-option--correct";
                  else if (index === selectedIndex) feedbackClass = "mcq-option--wrong";
                }
                return (
                  <button
                    key={`${index}-${label.slice(0, 24)}`}
                    type="button"
                    className={`mcq-option ${feedbackClass}`}
                    disabled={selectedIndex !== null || closing}
                    onClick={() => handleOptionClick(index)}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Timer */}
        <div className="mcq-timer">
          <div className="mcq-timer-track">
            <div className="mcq-timer-fill" style={{ width: `${timerPercent}%` }} />
          </div>
          <p className="mcq-timer-label">
            TIME LEFT: <strong>{timeLeft}s</strong>
          </p>
        </div>
      </div>
    </div>
  );
}
