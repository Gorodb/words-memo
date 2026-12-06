import { Alert, AppState, Platform } from 'react-native';
import notifee, {
  AlarmType,
  AndroidImportance,
  AndroidNotificationSetting,
  AuthorizationStatus,
  EventType,
  TriggerType,
  type Event,
  type Notification,
} from '@notifee/react-native';
import { subscribe } from '../../db/changes';
import { getSet } from '../../db/repositories/sets';
import { listWords } from '../../db/repositories/words';
import type { ID } from '../../domain/types';
import { navigationRef } from '../../navigation/navigationRef';
import { planReminders } from './plan';
import { hydrateReminders, useReminderStore } from './reminderStore';

const CHANNEL_ID = 'word-reminders';
/** Word edits come in bursts (typing, sync); plan once they settle. */
const RESCHEDULE_DEBOUNCE_MS = 2000;

interface ReminderTarget {
  setId: ID;
  wordId: ID;
}

/**
 * Asks for the notification permission (Android 13+, iOS). When it's denied,
 * offers the system settings and returns false.
 */
export async function ensureNotificationPermission(): Promise<boolean> {
  const { authorizationStatus } = await notifee.requestPermission();
  if (authorizationStatus !== AuthorizationStatus.DENIED) {
    return true;
  }
  Alert.alert(
    'Notifications are off',
    'Allow notifications for this app in the system settings to get word reminders.',
    [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Open settings',
        onPress: () => notifee.openNotificationSettings(),
      },
    ],
  );
  return false;
}

/**
 * Android: whether "Alarms & reminders" is allowed, so reminders come on
 * time. Inexact alarms can be several minutes late and come in bunches.
 */
export async function exactAlarmsAllowed(): Promise<boolean> {
  if (Platform.OS !== 'android') {
    return true;
  }
  const settings = await notifee.getNotificationSettings();
  return settings.android.alarm === AndroidNotificationSetting.ENABLED;
}

export function openExactAlarmSettings(): Promise<void> {
  return notifee.openAlarmPermissionSettings();
}

/** Cancels every scheduled reminder and plans them again from the settings. */
async function scheduleReminders(): Promise<void> {
  await notifee.cancelTriggerNotifications();
  const { setId, interval, hours, disable } = useReminderStore.getState();
  if (!setId) {
    return;
  }
  const set = await getSet(setId);
  if (!set) {
    disable(); // the set was deleted (here or on another device)
    return;
  }
  const words = (await listWords(setId)).filter(w => w.favoriteAt !== null);
  const plan = planReminders({
    wordIds: words.map(w => w.id),
    interval,
    hours,
    now: Date.now(),
  });
  if (plan.length === 0) {
    return;
  }
  await notifee.createChannel({
    id: CHANNEL_ID,
    name: 'Word reminders',
    description: 'Starred words of the chosen set during the day',
    importance: AndroidImportance.DEFAULT,
  });
  const alarmType = (await exactAlarmsAllowed())
    ? AlarmType.SET_EXACT_AND_ALLOW_WHILE_IDLE
    : AlarmType.SET_AND_ALLOW_WHILE_IDLE;
  const byId = new Map(words.map(w => [w.id, w]));
  for (const { at, wordId } of plan) {
    const word = byId.get(wordId)!;
    await notifee.createTriggerNotification(
      {
        id: `reminder-${at}`,
        title: word.term,
        body: word.translation,
        data: { setId, wordId },
        android: {
          channelId: CHANNEL_ID,
          smallIcon: 'ic_notification',
          pressAction: { id: 'default' },
          // Gone when the next one comes, so they don't pile up.
          timeoutAfter: interval * 60_000,
        },
      },
      {
        type: TriggerType.TIMESTAMP,
        timestamp: at,
        alarmManager: { type: alarmType },
      },
    );
  }
}

let queue: Promise<void> = Promise.resolve();

/** Runs one planning at a time, in order. */
export function rescheduleReminders(): Promise<void> {
  queue = queue.then(scheduleReminders).catch(e => {
    console.warn('Could not schedule reminders', e);
  });
  return queue;
}

let pendingTarget: ReminderTarget | null = null;
const openedIds = new Set<string>();

async function openTarget(target: ReminderTarget): Promise<void> {
  const set = await getSet(target.setId);
  if (!set) {
    return;
  }
  navigationRef.navigate('Set', {
    setId: set.id,
    title: set.name,
    wordId: target.wordId,
  });
}

/** Opens the set of a tapped reminder at its word (once the navigator is ready). */
function openFromNotification(notification: Notification | undefined): void {
  const { id, data } = notification ?? {};
  if (
    !id ||
    openedIds.has(id) ||
    typeof data?.setId !== 'string' ||
    typeof data?.wordId !== 'string'
  ) {
    return;
  }
  // A tap can arrive both as an event and as the initial notification.
  openedIds.add(id);
  const target = { setId: data.setId, wordId: data.wordId };
  if (navigationRef.isReady()) {
    openTarget(target);
  } else {
    pendingTarget = target;
  }
}

/** Notification events (taps) while the app is in the background or not running. */
export async function onReminderBackgroundEvent({
  type,
  detail,
}: Event): Promise<void> {
  if (type === EventType.PRESS) {
    openFromNotification(detail.notification);
  }
}

/** Call from NavigationContainer onReady: opens the reminder that launched the app. */
export async function onNavigationReady(): Promise<void> {
  const initial = await notifee.getInitialNotification();
  openFromNotification(initial?.notification);
  if (pendingTarget) {
    const target = pendingTarget;
    pendingTarget = null;
    openTarget(target);
  }
}

let started = false;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Loads the settings and keeps the schedule in step. Call once after initDatabase(). */
export function startReminders(): void {
  if (started) {
    return;
  }
  started = true;
  hydrateReminders();

  notifee.onForegroundEvent(({ type, detail }) => {
    if (type === EventType.PRESS) {
      openFromNotification(detail.notification);
    }
  });
  // Starred words change the plan; so does renaming or deleting the set.
  subscribe(tables => {
    if (!useReminderStore.getState().setId) {
      return;
    }
    if (tables.includes('words') || tables.includes('sets')) {
      clearTimeout(timer);
      timer = setTimeout(rescheduleReminders, RESCHEDULE_DEBOUNCE_MS);
    }
  });
  useReminderStore.subscribe((state, prev) => {
    if (
      state.setId !== prev.setId ||
      state.interval !== prev.interval ||
      state.hours !== prev.hours
    ) {
      rescheduleReminders();
    }
  });
  // Scheduled reminders run out after MAX_REMINDERS; top them up on every visit.
  AppState.addEventListener('change', state => {
    if (state === 'active') {
      rescheduleReminders();
    }
  });
  rescheduleReminders();
}
