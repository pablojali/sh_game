import { useEffect, useRef, type ReactNode } from 'react';
import { pencilSound } from '@/audio/pencil';
import hand from '@/assets/journal-hand.webp';
import styles from './JournalDialog.module.css';

/** Letters per second; long pages go faster so none takes much more than ~10 s. */
const RATE = 38;
const MAX_SECONDS = 10;
const PAUSE_SENTENCE = 0.28;
const PAUSE_COMMA = 0.12;
const PAUSE_PARAGRAPH = 0.4;

/** Scripts written without spaces between words (each character may end a line). */
const NO_SPACES = /[\u3000-\u9fff\uff00-\uffef]/;

/** One span per letter (`data-c`); words kept on one line, as the plain text would be. */
function letters(text: string): ReactNode[] {
  const out: ReactNode[] = [];
  text.split(/(\s+)/).forEach((part, i) => {
    if (!part) return;
    const chars = Array.from(part).map((ch, j) => (
      <span key={j} data-c="">
        {ch}
      </span>
    ));
    if (/^\s+$/.test(part) || NO_SPACES.test(part))
      out.push(...chars.map((c, j) => <span key={`${i}-${j}`}>{c}</span>));
    else
      out.push(
        <span key={i} className={styles.word}>
          {chars}
        </span>,
      );
  });
  return out;
}

/**
 * A new journal page writing itself: the paragraphs appear letter by letter, with a hand
 * holding a pen at the end of the line and the scratch of graphite on paper. A tap on the page writes
 * the rest at once; with reduced motion the page is simply there. Calls `onDone` when written.
 */
export function Handwriting({ paragraphs, onDone }: { paragraphs: string[]; onDone: () => void }) {
  const root = useRef<HTMLDivElement>(null);
  const pen = useRef<HTMLSpanElement>(null);
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  });

  useEffect(() => {
    const el = root.current;
    const page = el?.closest('article');
    const penEl = pen.current;
    if (!el || !page || !penEl) return;
    const chars = [...el.querySelectorAll<HTMLElement>('[data-c]')];
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    // When each letter appears.
    const rate = Math.max(RATE, chars.length / MAX_SECONDS);
    const plan: { el: HTMLElement; at: number }[] = [];
    let t = 0.35;
    let paragraph: Element | null = null;
    for (const c of chars) {
      const p = c.closest('p');
      if (paragraph && p !== paragraph) t += PAUSE_PARAGRAPH;
      paragraph = p;
      plan.push({ el: c, at: t });
      const ch = c.textContent ?? '';
      t += (/\s/.test(ch) ? 0.4 : 1) / rate;
      if ('.!?。！？…'.includes(ch)) t += PAUSE_SENTENCE;
      else if (',;:，、；：'.includes(ch)) t += PAUSE_COMMA;
    }

    let shown = 0;
    let frame = 0;
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(frame);
      pencilSound.stop();
      for (const { el: c } of plan.slice(shown)) c.style.visibility = 'visible';
      shown = plan.length;
      penEl.style.opacity = '0';
      page.removeEventListener('pointerdown', finish);
      doneRef.current();
    };
    if (reduced || chars.length === 0) {
      finish();
      return;
    }

    pencilSound.start();
    page.addEventListener('pointerdown', finish);
    const start = performance.now();
    const step = (now: number) => {
      const elapsed = (now - start) / 1000;
      for (let next = plan[shown]; next && next.at <= elapsed; next = plan[shown]) {
        next.el.style.visibility = 'visible';
        shown++;
      }
      const last = plan[shown - 1]?.el ?? plan[0]?.el;
      if (!last || (shown >= plan.length && elapsed > t + 0.3)) {
        finish();
        return;
      }
      // The pencil rests just after the last letter, bobbing while it writes.
      const upcoming = plan[shown];
      const writing = upcoming !== undefined && upcoming.at - elapsed < 0.09;
      const r = last.getBoundingClientRect();
      const box = page.getBoundingClientRect();
      const bob = writing ? Math.sin(elapsed * 2 * Math.PI * 9) * 2 : 0;
      // The layout may be scaled (small screens): measure in the page's own pixels.
      const scale = box.width / (page.offsetWidth || box.width) || 1;
      const x = ((shown === 0 ? r.left : r.right) - box.left) / scale + page.scrollLeft;
      const y = (r.bottom - box.top) / scale + page.scrollTop + bob;
      penEl.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      penEl.style.opacity = '1';
      pencilSound.level(
        writing ? 0.55 + 0.45 * Math.abs(Math.sin(elapsed * 2 * Math.PI * 6.5)) : 0,
      );
      // Keep the line being written in view.
      const below = r.bottom - (box.bottom - 24);
      if (below > 0) page.scrollTop += Math.ceil((below / scale) * 0.25);
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      page.removeEventListener('pointerdown', finish);
      pencilSound.stop();
    };
  }, []);

  return (
    <div ref={root} className={`${styles.narrative} ${styles.handwriting}`} aria-busy="true">
      {paragraphs.map((p, i) => (
        <p key={i} aria-label={p}>
          {letters(p)}
        </p>
      ))}
      <span ref={pen} className={styles.pen} aria-hidden="true">
        <img src={hand} alt="" draggable={false} />
      </span>
    </div>
  );
}
