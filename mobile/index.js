/**
 * @format
 */

import { AppRegistry } from 'react-native';
import notifee from '@notifee/react-native';
import App from './App';
import { name as appName } from './app.json';
import { onReminderBackgroundEvent } from './src/features/reminders/reminders';

// Taps on reminders while the app is in the background or not running.
notifee.onBackgroundEvent(onReminderBackgroundEvent);

AppRegistry.registerComponent(appName, () => App);
