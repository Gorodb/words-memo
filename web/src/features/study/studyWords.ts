/**
 * "Study words" game as a pure reducer (unit tested). Up to 10 words go
 * through four rounds: choose the translation, choose the word, fill the
 * gaps, write the word. Each round ends with repeat passes over the words
 * answered wrong: one for most rounds, two for the gaps round (fewer letters
 * hidden each time). Words without a single mistake or hint are learned at
 * the end; the screen writes that to the database.
 *
 * The "Fill the gaps" mode runs the same reducer with `FILL_GAPS_ROUNDS`.
 */
import type { ID, Word } from '../../domain/types';
import { GAP_RATIOS, pickGaps, wrongGaps } from './gaps';
import type { WordSide } from './modes';
import {
  correctPrefixLength,
  hintText,
  isCorrect,
  normalizeAnswer,
} from './session';

export const STUDY_WORDS_COUNT = 10;
const CHOICES = 4;

export interface StudyWordsRound {
  title: string;
  /** gaps: the word with letters hidden (`GAP_RATIOS` per pass), type them. */
  kind: 'choose' | 'gaps' | 'write';
  prompt: WordSide;
  answer: WordSide;
}

export const STUDY_WORDS_ROUNDS: StudyWordsRound[] = [
  {
    title: 'Choose the translation',
    kind: 'choose',
    prompt: 'term',
    answer: 'translation',
  },
  {
    title: 'Choose the word',
    kind: 'choose',
    prompt: 'translation',
    answer: 'term',
  },
  {
    title: 'Fill the gaps',
    kind: 'gaps',
    prompt: 'translation',
    answer: 'term',
  },
  {
    title: 'Write the word',
    kind: 'write',
    prompt: 'translation',
    answer: 'term',
  },
];

/** The "Fill the gaps" mode: the gaps round alone. */
export const FILL_GAPS_ROUNDS: StudyWordsRound[] = [
  {
    title: 'Fill the gaps',
    kind: 'gaps',
    prompt: 'translation',
    answer: 'term',
  },
];

/** First pass plus repeat passes over the mistakes. */
export function roundPasses(round: StudyWordsRound): number {
  return round.kind === 'gaps' ? GAP_RATIOS.length : 2;
}

export type GameWord = Pick<Word, 'id' | 'term' | 'translation'> & {
  /** Learned flag in the database when the game started. */
  learned: boolean;
};

/** Where wrong options come from: the set first, then other sets. */
export interface OptionPools {
  set: Pick<Word, 'id' | 'term' | 'translation'>[];
  other: Pick<Word, 'id' | 'term' | 'translation'>[];
}

export type StudyWordsAnswer =
  | { kind: 'choose'; choice: string; correct: boolean }
  /**
   * letters: one per gap. wrong: indices (into the word's characters) of the
   * gaps filled wrong. marked: wrong, then "I was correct" (a typo).
   */
  | {
      kind: 'gaps';
      letters: string[];
      wrong: number[];
      correct: boolean;
      marked: boolean;
    }
  /**
   * hinted: a Hint was used, which counts as a mistake even when correct.
   * marked: wrong, then "Mark as correct" (a typo).
   */
  | {
      kind: 'write';
      input: string;
      correct: boolean;
      hinted: boolean;
      marked: boolean;
    };

export interface StudyWordsState {
  words: Record<ID, GameWord>;
  /** Words of the game in their first order. */
  ids: ID[];
  pools: OptionPools;
  /** The rounds of this game (`STUDY_WORDS_ROUNDS` or `FILL_GAPS_ROUNDS`). */
  rounds: StudyWordsRound[];
  /** Index into `rounds`. */
  round: number;
  /** 0 = first pass of the round; then repeat passes over its mistakes. */
  pass: number;
  /** Words of the current pass, in the order they are asked. */
  queue: ID[];
  index: number;
  /** Options per word in the current pass (choose rounds). */
  options: Record<ID, string[]>;
  /** Hidden letters per word in the current pass (gaps rounds), see gaps.ts. */
  gaps: Record<ID, number[]>;
  /** Answer to the current question; null = not answered yet. */
  answer: StudyWordsAnswer | null;
  /** Write round: letters shown by Hint, and a remount counter for the input. */
  hints: number;
  revision: number;
  /** Answered wrong in the current pass (asked again in the next pass, if any). */
  missed: ID[];
  /** Answered wrong or with a hint at least once in the game. */
  mistakes: ID[];
  /** `missed` and `mistakes` before the current answer ("Mark as correct" restores them). */
  beforeAnswer: { missed: ID[]; mistakes: ID[] } | null;
  finished: boolean;
}

export type StudyWordsAction =
  | { type: 'choose'; option: string }
  | { type: 'check'; input: string }
  /** Gaps round: the letters typed into the gaps, in order. */
  | { type: 'fill'; letters: string[] }
  /** `input`: what is typed now; its correct beginning is kept. */
  | { type: 'hint'; input: string }
  /** Write / gaps round: a wrong answer was a typo. Still a mistake after a Hint. */
  | { type: 'markCorrect' }
  | { type: 'next'; random?: () => number };

function shuffled<T>(items: T[], random: () => number): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * Up to `count` words: the `first` ones (e.g. last game's mistakes), then
 * random others. The result is in random order.
 */
export function pickStudyWords(
  candidates: Word[],
  first: ID[] = [],
  count = STUDY_WORDS_COUNT,
  random: () => number = Math.random,
): Word[] {
  const priority = new Set(first);
  const picked = [
    ...shuffled(
      candidates.filter(w => priority.has(w.id)),
      random,
    ),
    ...shuffled(
      candidates.filter(w => !priority.has(w.id)),
      random,
    ),
  ].slice(0, count);
  return shuffled(picked, random);
}

/**
 * The right answer and up to 3 different wrong ones, shuffled. Wrong ones
 * come from other words of the set, then from other sets.
 */
export function buildOptions(
  word: Pick<Word, 'id' | 'term' | 'translation'>,
  side: WordSide,
  pools: OptionPools,
  random: () => number,
): string[] {
  const answer = word[side];
  const seen = new Set([normalizeAnswer(answer)]);
  const wrong: string[] = [];
  for (const pool of [pools.set, pools.other]) {
    for (const other of shuffled(pool, random)) {
      if (wrong.length === CHOICES - 1) {
        break;
      }
      const text = other[side];
      const key = normalizeAnswer(text);
      if (other.id !== word.id && key && !seen.has(key)) {
        seen.add(key);
        wrong.push(text);
      }
    }
  }
  return shuffled([answer, ...wrong], random);
}

function startPass(
  state: StudyWordsState,
  round: number,
  ids: ID[],
  pass: number,
  random: () => number,
): StudyWordsState {
  const { kind, answer } = state.rounds[round];
  const queue = shuffled(ids, random);
  return {
    ...state,
    round,
    pass,
    queue,
    index: 0,
    options:
      kind === 'choose'
        ? Object.fromEntries(
            queue.map(id => [
              id,
              buildOptions(state.words[id], answer, state.pools, random),
            ]),
          )
        : {},
    gaps:
      kind === 'gaps'
        ? Object.fromEntries(
            queue.map(id => [
              id,
              pickGaps(state.words[id][answer], GAP_RATIOS[pass], random),
            ]),
          )
        : {},
    answer: null,
    beforeAnswer: null,
    hints: 0,
    revision: 0,
    missed: [],
  };
}

export function createStudyWords(
  words: Word[],
  pools: OptionPools,
  random: () => number = Math.random,
  rounds: StudyWordsRound[] = STUDY_WORDS_ROUNDS,
): StudyWordsState {
  const initial: StudyWordsState = {
    words: Object.fromEntries(
      words.map(w => [
        w.id,
        {
          id: w.id,
          term: w.term,
          translation: w.translation,
          learned: w.learnedAt !== null,
        },
      ]),
    ),
    ids: words.map(w => w.id),
    pools,
    rounds,
    round: 0,
    pass: 0,
    queue: [],
    index: 0,
    options: {},
    gaps: {},
    answer: null,
    hints: 0,
    revision: 0,
    missed: [],
    mistakes: [],
    beforeAnswer: null,
    finished: words.length === 0,
  };
  return words.length === 0
    ? initial
    : startPass(initial, 0, initial.ids, 0, random);
}

export function currentWord(state: StudyWordsState): GameWord | null {
  if (state.finished) {
    return null;
  }
  const id = state.queue[state.index];
  return id === undefined ? null : state.words[id];
}

export function currentRound(state: StudyWordsState): StudyWordsRound {
  return state.rounds[state.round];
}

/** Hidden letters of the current word (gaps rounds), see gaps.ts. */
export function currentGaps(state: StudyWordsState): number[] {
  const word = currentWord(state);
  return word ? state.gaps[word.id] ?? [] : [];
}

/** The text the user has to give for the current question. */
function expected(state: StudyWordsState, word: GameWord): string {
  return word[currentRound(state).answer];
}

function answered(
  state: StudyWordsState,
  word: GameWord,
  answer: StudyWordsAnswer,
): StudyWordsState {
  const mistake = !answer.correct || (answer.kind === 'write' && answer.hinted);
  const add = (ids: ID[]) => (ids.includes(word.id) ? ids : [...ids, word.id]);
  return {
    ...state,
    answer,
    beforeAnswer: { missed: state.missed, mistakes: state.mistakes },
    missed: mistake ? add(state.missed) : state.missed,
    mistakes: mistake ? add(state.mistakes) : state.mistakes,
  };
}

export function studyWordsReducer(
  state: StudyWordsState,
  action: StudyWordsAction,
): StudyWordsState {
  const word = currentWord(state);
  if (!word && action.type !== 'next') {
    return state;
  }
  switch (action.type) {
    case 'choose':
      if (state.answer || currentRound(state).kind !== 'choose') {
        return state;
      }
      return answered(state, word!, {
        kind: 'choose',
        choice: action.option,
        correct: isCorrect(action.option, expected(state, word!)),
      });

    case 'check':
      if (state.answer || currentRound(state).kind !== 'write') {
        return state;
      }
      return answered(state, word!, {
        kind: 'write',
        input: action.input,
        correct: isCorrect(action.input, expected(state, word!)),
        hinted: state.hints > 0,
        marked: false,
      });

    case 'fill': {
      if (state.answer || currentRound(state).kind !== 'gaps') {
        return state;
      }
      const wrong = wrongGaps(
        expected(state, word!),
        currentGaps(state),
        action.letters,
      );
      return answered(state, word!, {
        kind: 'gaps',
        letters: action.letters,
        wrong,
        correct: wrong.length === 0,
        marked: false,
      });
    }

    case 'markCorrect': {
      const { answer, beforeAnswer } = state;
      if (answer?.kind === 'gaps' && !answer.correct) {
        return {
          ...state,
          answer: { ...answer, correct: true, marked: true },
          ...(beforeAnswer && beforeAnswer),
        };
      }
      if (answer?.kind !== 'write' || answer.correct) {
        return state;
      }
      return {
        ...state,
        answer: { ...answer, correct: true, marked: true },
        // Without a hint it's as if the word was typed right.
        ...(!answer.hinted && beforeAnswer && beforeAnswer),
      };
    }

    case 'hint': {
      if (state.answer || currentRound(state).kind !== 'write') {
        return state;
      }
      // Keep the correctly typed beginning, drop the rest, add one letter.
      const answer = expected(state, word!);
      const length = [...answer.trim()].length;
      return {
        ...state,
        hints: Math.min(correctPrefixLength(action.input, answer) + 1, length),
        revision: state.revision + 1,
      };
    }

    case 'next': {
      if (state.finished || !state.answer) {
        return state;
      }
      const random = action.random ?? Math.random;
      if (state.index + 1 < state.queue.length) {
        return {
          ...state,
          index: state.index + 1,
          answer: null,
          beforeAnswer: null,
          hints: 0,
          revision: 0,
        };
      }
      if (
        state.pass + 1 < roundPasses(currentRound(state)) &&
        state.missed.length > 0
      ) {
        return startPass(
          state,
          state.round,
          state.missed,
          state.pass + 1,
          random,
        );
      }
      if (state.round + 1 < state.rounds.length) {
        return startPass(state, state.round + 1, state.ids, 0, random);
      }
      return { ...state, answer: null, finished: true };
    }
  }
}

/** What the input shows after Hint in the write round. */
export function hintSeed(state: StudyWordsState): string {
  const word = currentWord(state);
  return word ? hintText(expected(state, word), state.hints) : '';
}

/** The answer to the current question (shown after a wrong answer). */
export function expectedAnswer(state: StudyWordsState): string {
  const word = currentWord(state);
  return word ? expected(state, word) : '';
}

/** Words without any mistake or hint are learned; the rest stay to learn. */
export function studyWordsResult(state: StudyWordsState): {
  learned: GameWord[];
  toLearn: GameWord[];
} {
  const mistakes = new Set(state.mistakes);
  const words = state.ids.map(id => state.words[id]);
  return {
    learned: words.filter(w => !mistakes.has(w.id)),
    toLearn: words.filter(w => mistakes.has(w.id)),
  };
}
