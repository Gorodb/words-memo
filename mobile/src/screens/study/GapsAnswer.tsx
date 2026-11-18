import React, { useRef, useState } from 'react';
import {
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputInstance,
} from 'react-native';
import { TextButton } from '../../components/TextButton';
import { gapChars } from '../../features/study/gaps';
import { useAppTheme } from '../../theme/ThemeProvider';

export const GAP_CORRECT = '#2E9E5B';

/**
 * The word with hidden letters: one small input per gap, shown as "_" while
 * empty. A typed letter jumps to the next gap, and focusing a gap selects its
 * letter so the next key replaces it. Filling the last gap when all are
 * filled checks the word (so does Check or the keyboard's Done).
 *
 * After the answer: the right word as text, with the gap letters green, and
 * red where they were wrong. Mount it with a new `key` for every question.
 */
export function GapsAnswer({
  term,
  gaps,
  answer,
  onFill,
}: {
  term: string;
  /** Indices into `gapChars(term)` of the hidden letters, ascending. */
  gaps: number[];
  /** Indices of the gaps filled wrong; null = not answered yet. */
  answer: { wrong: number[] } | null;
  onFill: (letters: string[]) => void;
}) {
  const { colors } = useAppTheme();
  const chars = gapChars(term);
  const gapOf = new Map(gaps.map((charIndex, i) => [charIndex, i]));
  const letters = useRef<string[]>(gaps.map(() => ''));
  const inputs = useRef<(TextInputInstance | null)[]>([]);
  // Inputs are uncontrolled: to replace a cell's text from code, remount it
  // with a new seed (`key`). Only needed when a key was typed next to a letter.
  const [seeds, setSeeds] = useState<{ text: string; revision: number }[]>(() =>
    gaps.map(() => ({ text: '', revision: 0 })),
  );

  const focusGap = (i: number) => inputs.current[i]?.focus();

  const onChange = (i: number, text: string) => {
    const typed = [...text];
    if (typed.length === 0) {
      letters.current[i] = '';
      return;
    }
    // Usually the selected letter is replaced; if the caret was next to it,
    // keep the new key.
    const previous = letters.current[i];
    const letter =
      typed.length === 1
        ? typed[0]
        : typed[0] === previous
        ? typed[typed.length - 1]
        : typed[0];
    letters.current[i] = letter;
    if (typed.length > 1) {
      setSeeds(prev =>
        prev.map((seed, j) =>
          j === i ? { text: letter, revision: seed.revision + 1 } : seed,
        ),
      );
    }
    const firstEmpty = letters.current.findIndex(l => l === '');
    if (i + 1 < gaps.length) {
      focusGap(i + 1);
    } else if (firstEmpty >= 0) {
      focusGap(firstEmpty);
    } else {
      onFill([...letters.current]);
    }
  };

  const onBackspace = (i: number) => {
    // On an empty gap Backspace goes back to the previous one.
    if (letters.current[i] === '' && i > 0) {
      focusGap(i - 1);
    }
  };

  // Words stay together on a line where they fit; long ones wrap anyway.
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
    const color = wrong.size > 0 ? colors.danger : GAP_CORRECT;
    return (
      <View
        style={[
          styles.card,
          { borderColor: color, backgroundColor: colors.surface },
        ]}
      >
        <Text
          style={[styles.result, { color: colors.text }]}
          accessibilityLabel={term}
        >
          {chars.map((char, i) =>
            gapOf.has(i) ? (
              <Text
                key={i}
                style={[
                  styles.resultGap,
                  wrong.has(i)
                    ? { color: colors.danger, backgroundColor: DANGER_BG }
                    : { color: GAP_CORRECT },
                ]}
              >
                {char}
              </Text>
            ) : (
              char
            ),
          )}
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.wrapper}>
      <View
        style={[
          styles.card,
          { borderColor: colors.border, backgroundColor: colors.surface },
        ]}
      >
        <View style={styles.words}>
          {words.map((indices, w) => (
            <View key={w} style={styles.word}>
              {indices.map(i => {
                const gap = gapOf.get(i);
                if (gap === undefined) {
                  return (
                    <Text
                      key={i}
                      style={[styles.letter, { color: colors.text }]}
                    >
                      {chars[i]}
                    </Text>
                  );
                }
                return (
                  <TextInput
                    key={`${i}-${seeds[gap].revision}`}
                    ref={ref => {
                      inputs.current[gap] = ref;
                    }}
                    defaultValue={seeds[gap].text}
                    // Not after a remount: that would take the focus back.
                    autoFocus={gap === 0 && seeds[gap].revision === 0}
                    selectTextOnFocus
                    placeholder="_"
                    placeholderTextColor={colors.textSecondary}
                    onChangeText={text => onChange(gap, text)}
                    onKeyPress={e => {
                      if (e.nativeEvent.key === 'Backspace') {
                        onBackspace(gap);
                      }
                    }}
                    submitBehavior="submit"
                    onSubmitEditing={() => onFill([...letters.current])}
                    returnKeyType="done"
                    autoCapitalize="none"
                    autoCorrect={false}
                    spellCheck={false}
                    autoComplete="off"
                    importantForAutofill="no"
                    accessibilityLabel={`Letter ${gap + 1} of ${gaps.length}`}
                    style={[
                      styles.gap,
                      {
                        color: colors.text,
                        borderColor: colors.primary,
                        backgroundColor: colors.background,
                      },
                    ]}
                  />
                );
              })}
            </View>
          ))}
        </View>
      </View>
      <View style={styles.buttons}>
        <TextButton
          title="Check"
          onPress={() => onFill([...letters.current])}
        />
      </View>
    </View>
  );
}

const DANGER_BG = 'rgba(217, 63, 63, 0.18)';

const styles = StyleSheet.create({
  wrapper: { gap: 8 },
  card: {
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 16,
    alignItems: 'center',
  },
  words: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    columnGap: 14,
    rowGap: 8,
  },
  word: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 3,
  },
  letter: {
    fontSize: 24,
    fontWeight: '500',
    minWidth: 10,
    textAlign: 'center',
  },
  gap: {
    width: 28,
    height: 40,
    borderBottomWidth: 2,
    borderRadius: 6,
    padding: 0,
    fontSize: 24,
    fontWeight: '600',
    textAlign: 'center',
    includeFontPadding: false,
  },
  result: { fontSize: 24, fontWeight: '500', textAlign: 'center' },
  resultGap: { fontWeight: '700' },
  buttons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginRight: -12,
  },
});
