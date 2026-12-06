import { createNavigationContainerRef } from '@react-navigation/native';
import type { RootStackParamList } from './types';

/** Navigation from outside React (a tapped notification). */
export const navigationRef = createNavigationContainerRef<RootStackParamList>();
