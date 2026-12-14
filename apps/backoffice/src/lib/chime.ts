/**
 * The bell's sound (13 Dec 2026, the user: "beel should make a noise that something came"): a short, soft two-note
 * chime made in the browser, so there is no sound file to load. It rings when the unread count on the desk the reader
 * is in goes up, and on a switch into a desk or workspace with anything unread (13 Dec 2026, the user: "Chime on any
 * unread"). Opening or reloading the page does not ring. There is no switch to turn it off (the user, 13 Dec 2026).
 */

/** The unread count last heard, and the desk and workspace ("SPACE:ROLE") it was counted in. */
export type Heard = { desk: string; count: number };

/**
 * Whether a count read now rings. On the desk counted before: more unread than before. On the first count after the
 * cache was emptied: anything unread, if it is a switch from another desk (lastDesk); nothing after the page opens.
 */
export function rings(before: Heard | null, now: Heard, lastDesk: string | null): boolean {
  if (before !== null && before.desk === now.desk) return now.count > before.count;
  return lastDesk !== null && lastDesk !== now.desk && now.count > 0;
}

let audio: AudioContext | null = null;

/** The page's sound, made the first time it is needed; null where the browser has none. */
function context(): AudioContext | null {
  if (typeof window === "undefined" || typeof window.AudioContext !== "function") return null;
  audio ??= new window.AudioContext();
  return audio;
}

// A browser lets a page make a sound only once it has been started from a click or a key press, so it is started on the
// reader's first one anywhere in the app; a chime before that stays quiet rather than failing.
if (typeof document !== "undefined") {
  const unlock = () => {
    const sound = context();
    if (sound === null) return;
    void sound.resume().then(() => {
      if (sound.state === "running") {
        document.removeEventListener("pointerdown", unlock, true);
        document.removeEventListener("keydown", unlock, true);
      }
    });
  };
  document.addEventListener("pointerdown", unlock, true);
  document.addEventListener("keydown", unlock, true);
}

/** Plays the chime. */
export function chime() {
  const sound = context();
  if (sound === null) return;
  const play = () => {
    const start = sound.currentTime;
    [880, 1318.5].forEach((hertz, index) => {
      const tone = sound.createOscillator();
      const level = sound.createGain();
      const at = start + index * 0.14;
      tone.type = "sine";
      tone.frequency.value = hertz;
      level.gain.setValueAtTime(0, at);
      level.gain.linearRampToValueAtTime(0.4, at + 0.01);
      level.gain.exponentialRampToValueAtTime(0.0001, at + 0.8);
      tone.connect(level).connect(sound.destination);
      tone.start(at);
      tone.stop(at + 0.85);
    });
  };
  if (sound.state === "running") {
    play();
  } else {
    sound.resume().then(play, () => {
      // Not started yet: the reader has not clicked or typed in the app since it opened.
    });
  }
}
