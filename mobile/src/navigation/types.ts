import type { NavigatorScreenParams } from '@react-navigation/native';
import type { ID } from '../domain/types';
import type { StudyModeId } from '../features/study/modes';

export type FoldersStackParamList = {
  Folders: undefined;
  Folder: { folderId: ID; title: string };
};

export type TabParamList = {
  FoldersTab: NavigatorScreenParams<FoldersStackParamList>;
  SetsTab: undefined;
  LanguagesTab: undefined;
  SettingsTab: undefined;
};

/** Screens pushed above the tab bar, reachable from both Folders and Sets tabs. */
export type RootStackParamList = {
  Tabs: NavigatorScreenParams<TabParamList>;
  /** `wordId`: scroll to this word and highlight it (from a reminder). */
  Set: { setId: ID; title: string; wordId?: ID };
  Study: { wordIds: ID[]; modeId: StudyModeId };
  /** Flashcards over the set's words that are not learned yet. */
  Flashcards: { setId: ID };
  /**
   * "Study words" game over up to 10 random words: of `wordIds` when given
   * (a selection), else of the set's words that are not learned.
   */
  StudyWords: { setId: ID; wordIds?: ID[] };
  /**
   * "Fill the gaps" over every word of `wordIds` when given (a selection),
   * else over the set's words that are not learned.
   */
  FillGaps: { setId: ID; wordIds?: ID[] };
};

declare global {
  namespace ReactNavigation {
    interface RootParamList extends RootStackParamList {}
  }
}
