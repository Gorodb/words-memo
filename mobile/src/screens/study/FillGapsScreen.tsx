import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useReducer,
  useRef,
  useState,
} from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ScrollViewInstance,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { X } from 'lucide-react-native';
import { EmptyState } from '../../components/EmptyState';
import { IconButton } from '../../components/IconButton';
import { LabeledDivider } from '../../components/LabeledDivider';
import { TextButton } from '../../components/TextButton';
import { listWords } from '../../db/repositories/words';
import { useQuery } from '../../db/useQuery';
import type { ID, Word } from '../../domain/types';
import { GAP_RATIOS } from '../../features/study/gaps';
import {
  createStudyWords,
  currentGaps,
  currentRound,
  currentWord,
  FILL_GAPS_ROUNDS,
  pickStudyWords,
  studyWordsReducer,
  studyWordsResult,
  type GameWord,
} from '../../features/study/studyWords';
import { useAppTheme } from '../../theme/ThemeProvider';
import { plural } from '../../utils/plural';
import { useKeyboardHeight } from '../../utils/useKeyboardHeight';
import type { RootStackParamList } from '../../navigation/types';
import { GapsAnswer } from './GapsAnswer';

type Props = NativeStackScreenProps<RootStackParamList, 'FillGaps'>;

const NO_POOLS = { set: [], other: [] };

/**
 * "Fill the gaps" over the set's words to learn (or a selection): the
 * translation and the word with 80% of its letters hidden. Mistakes come back
 * with 60%, then 30% hidden. The end lists the words to revise. Nothing is
 * written to the database.
 */
export function FillGapsScreen({ navigation, route }: Props) {
  const { setId, wordIds } = route.params;
  const load = useCallback(() => listWords(setId), [setId]);
  const { data: setWords } = useQuery(load, []);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: 'Fill the gaps',
      headerBackVisible: false,
      headerLeft: () => (
        <IconButton
          icon={X}
          accessibilityLabel="Close"
          onPress={() => navigation.goBack()}
        />
      ),
    });
  }, [navigation]);

  if (!setWords) {
    return null;
  }
  const ids = wordIds && new Set(wordIds);
  const words = ids
    ? setWords.filter(w => ids.has(w.id))
    : setWords.filter(w => w.learnedAt === null);
  if (words.length === 0) {
    return (
      <EmptyState
        title="No words to learn"
        hint="Every word in this set is learned. Reset progress in the set menu to start over."
      />
    );
  }
  return <Games words={words} onClose={() => navigation.goBack()} />;
}

/** "Practice mistakes" starts a new game over the last one's mistakes. */
function Games({ words, onClose }: { words: Word[]; onClose: () => void }) {
  const [game, setGame] = useState({ run: 0, words });
  return (
    <Game
      key={game.run}
      words={game.words}
      onClose={onClose}
      onPractice={mistakes =>
        setGame(g => ({
          run: g.run + 1,
          words: words.filter(w => mistakes.includes(w.id)),
        }))
      }
    />
  );
}

function Game({
  words,
  onClose,
  onPractice,
}: {
  words: Word[];
  onClose: () => void;
  onPractice: (mistakes: ID[]) => void;
}) {
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const keyboardHeight = useKeyboardHeight();
  const [state, dispatch] = useReducer(studyWordsReducer, null, () =>
    createStudyWords(
      pickStudyWords(words, [], words.length),
      NO_POOLS,
      Math.random,
      FILL_GAPS_ROUNDS,
    ),
  );
  const word = currentWord(state);
  const round = currentRound(state);
  const scroll = useRef<ScrollViewInstance>(null);
  useEffect(() => {
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [state.pass, state.index, state.finished]);

  return (
    <ScrollView
      ref={scroll}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={[
        styles.content,
        // The keyboard covers the navigation bar, so pad by one or the other.
        { paddingBottom: 32 + (keyboardHeight || insets.bottom) },
      ]}
    >
      {state.finished || !word ? (
        <Result
          words={studyWordsResult(state)}
          onClose={onClose}
          onPractice={() => onPractice(state.mistakes)}
        />
      ) : (
        <>
          <View style={styles.progress}>
            <Text style={[styles.title, { color: colors.text }]}>
              {state.pass > 0
                ? `Mistakes · ${Math.round(
                    GAP_RATIOS[state.pass] * 100,
                  )}% hidden`
                : 'Fill the gaps'}
            </Text>
            <Text style={[styles.counter, { color: colors.textSecondary }]}>
              {state.index + 1} / {state.queue.length}
            </Text>
          </View>
          <View
            style={[
              styles.promptCard,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Text style={[styles.prompt, { color: colors.text }]}>
              {word[round.prompt]}
            </Text>
          </View>
          <GapsAnswer
            key={`${state.pass}-${state.index}`}
            term={word[round.answer]}
            gaps={currentGaps(state)}
            answer={state.answer?.kind === 'gaps' ? state.answer : null}
            onFill={letters => dispatch({ type: 'fill', letters })}
          />
          {state.answer ? (
            <View style={styles.buttons}>
              {state.answer.kind === 'gaps' && !state.answer.correct ? (
                <TextButton
                  title="I was correct"
                  variant="secondary"
                  onPress={() => dispatch({ type: 'markCorrect' })}
                />
              ) : null}
              <TextButton
                title="Next"
                onPress={() => dispatch({ type: 'next' })}
              />
            </View>
          ) : null}
        </>
      )}
    </ScrollView>
  );
}

function Result({
  words: { learned, toLearn },
  onClose,
  onPractice,
}: {
  words: { learned: GameWord[]; toLearn: GameWord[] };
  onClose: () => void;
  onPractice: () => void;
}) {
  const { colors } = useAppTheme();
  const perfect = toLearn.length === 0;
  return (
    <View>
      <View style={styles.resultHeader}>
        <Text style={[styles.resultTitle, { color: colors.text }]}>
          {perfect ? 'Well done!' : 'Finished'}
        </Text>
        <Text style={[styles.resultText, { color: colors.textSecondary }]}>
          {perfect
            ? `No mistakes in ${plural(learned.length, 'word')}.`
            : `${plural(toLearn.length, 'word')} to revise · ${
                learned.length
              } without mistakes`}
        </Text>
      </View>
      {!perfect ? (
        <>
          <LabeledDivider label={`To revise (${toLearn.length})`} />
          <WordList words={toLearn} />
        </>
      ) : null}
      <View style={styles.resultButtons}>
        <TextButton title="Close" variant="secondary" onPress={onClose} />
        {!perfect ? (
          <TextButton title="Practice mistakes" onPress={onPractice} />
        ) : null}
      </View>
    </View>
  );
}

function WordList({ words }: { words: GameWord[] }) {
  const { colors } = useAppTheme();
  return (
    <View
      style={[
        styles.list,
        { backgroundColor: colors.surface, borderColor: colors.border },
      ]}
    >
      {words.map((w, i) => (
        <View
          key={w.id}
          style={[
            styles.listRow,
            i > 0 && {
              borderTopColor: colors.border,
              borderTopWidth: StyleSheet.hairlineWidth,
            },
          ]}
        >
          <Text style={[styles.listTerm, { color: colors.text }]}>
            {w.term}
          </Text>
          <Text
            style={[styles.listTranslation, { color: colors.textSecondary }]}
          >
            {w.translation}
          </Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 14, flexGrow: 1 },
  progress: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
  },
  title: { fontSize: 15, fontWeight: '600' },
  counter: { fontSize: 14 },
  promptCard: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 14,
    paddingHorizontal: 18,
    paddingVertical: 20,
    alignItems: 'center',
  },
  prompt: { fontSize: 22, fontWeight: '600', textAlign: 'center' },
  buttons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginRight: -12,
  },
  resultHeader: { alignItems: 'center', gap: 6, paddingVertical: 16 },
  resultTitle: { fontSize: 24, fontWeight: '700' },
  resultText: { fontSize: 15, textAlign: 'center' },
  list: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    marginVertical: 6,
  },
  listRow: { paddingHorizontal: 14, paddingVertical: 10, gap: 2 },
  listTerm: { fontSize: 16, fontWeight: '500' },
  listTranslation: { fontSize: 14 },
  resultButtons: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
});
