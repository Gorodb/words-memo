import { Fragment, useEffect, useRef, useState } from 'react';
import { gapChars } from '../../features/study/gaps';
import { Button } from '../../ui/Button';

/**
 * The word with hidden letters: one small input per gap ("_" while empty).
 * A typed letter jumps to the next gap; focusing a gap selects its letter so
 * the next key replaces it. Filling the last gap when all are filled checks
 * the word (so do Check and Enter). After the answer: the right word, gap
 * letters green, red where they were wrong. Mount it with a new `key` per
 * question. Same behavior as the app's `screens/study/GapsAnswer.tsx`.
 */
export function GapsAnswer({
  term,
  gaps,
  answer,
  onFill,
}: {
  term: string;
  gaps: number[];
  answer: { wrong: number[] } | null;
  onFill: (letters: string[]) => void;
}) {
  const chars = gapChars(term);
  const gapOf = new Map(gaps.map((charIndex, i) => [charIndex, i]));
  const [letters, setLetters] = useState<string[]>(() => gaps.map(() => ''));
  const inputs = useRef<(HTMLInputElement | null)[]>([]);

  useEffect(() => inputs.current[0]?.focus(), []);

  const focusGap = (i: number) => inputs.current[i]?.focus();

  const onChange = (i: number, text: string) => {
    const typed = [...text];
    const next = [...letters];
    if (typed.length === 0) {
      next[i] = '';
      setLetters(next);
      return;
    }
    // If the caret was next to the letter, keep the new key.
    next[i] = typed.length === 1 ? typed[0] : typed[0] === letters[i] ? typed[typed.length - 1] : typed[0];
    setLetters(next);
    const firstEmpty = next.findIndex(l => l === '');
    if (i + 1 < gaps.length) {
      focusGap(i + 1);
    } else if (firstEmpty >= 0) {
      focusGap(firstEmpty);
    } else {
      onFill(next);
    }
  };

  // Words stay together on a line where they fit.
  const words: number[][] = [[]];
  chars.forEach((char, i) => {
    if (/\s/.test(char)) {
      words.push([]);
    } else {
      words[words.length - 1].push(i);
    }
  });

  if (answer) {
    const wrong = new Set(answer.wrong);
    return (
      <div
        className={`mx-auto w-full max-w-md rounded-2xl border-2 bg-surface px-4 py-4 text-center text-2xl font-medium break-words ${
          wrong.size > 0 ? 'border-danger' : 'border-success'
        }`}
      >
        {chars.map((char, i) =>
          gapOf.has(i) ? (
            <span
              key={i}
              className={`font-bold ${wrong.has(i) ? 'rounded bg-danger/20 text-danger' : 'text-success'}`}
            >
              {char}
            </span>
          ) : (
            <Fragment key={i}>{char}</Fragment>
          ),
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-3">
      <div className="flex flex-wrap justify-center gap-x-4 gap-y-2 rounded-2xl border border-line bg-surface px-3 py-4">
        {words.map((indices, w) => (
          <div key={w} className="flex flex-wrap items-center gap-1">
            {indices.map(i => {
              const gap = gapOf.get(i);
              if (gap === undefined) {
                return (
                  <span key={i} className="min-w-3 text-center text-2xl font-medium">
                    {chars[i]}
                  </span>
                );
              }
              return (
                <input
                  key={i}
                  ref={el => {
                    inputs.current[gap] = el;
                  }}
                  value={letters[gap]}
                  placeholder="_"
                  onFocus={e => e.target.select()}
                  onChange={e => onChange(gap, e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      onFill(letters);
                    } else if (e.key === 'Backspace' && letters[gap] === '' && gap > 0) {
                      e.preventDefault();
                      focusGap(gap - 1);
                    } else if (e.key === 'ArrowLeft' && gap > 0) {
                      e.preventDefault();
                      focusGap(gap - 1);
                    } else if (e.key === 'ArrowRight' && gap + 1 < gaps.length) {
                      e.preventDefault();
                      focusGap(gap + 1);
                    }
                  }}
                  autoCapitalize="none"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  aria-label={`Letter ${gap + 1} of ${gaps.length}`}
                  className="h-11 w-8 rounded-md border-b-2 border-primary bg-surface-2 p-0 text-center text-2xl font-semibold outline-none placeholder:text-muted focus:bg-primary/10"
                />
              );
            })}
          </div>
        ))}
      </div>
      <div className="flex justify-center">
        <Button onClick={() => onFill(letters)}>Check</Button>
      </div>
    </div>
  );
}
