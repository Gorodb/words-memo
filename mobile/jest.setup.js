/* eslint-env jest */
require('react-native-gesture-handler/jestSetup');

jest.mock('react-native-reanimated', () =>
  require('react-native-reanimated/mock'),
);
jest.mock('@gorhom/bottom-sheet', () => require('@gorhom/bottom-sheet/mock'));

jest.mock('@op-engineering/op-sqlite', () => {
  const empty = { rows: [], rowsAffected: 0 };
  return {
    open: () => ({
      executeSync: () => empty,
      execute: () => Promise.resolve(empty),
      transaction: fn => fn({ execute: () => Promise.resolve(empty) }),
    }),
  };
});

// Needs real worklets internals; a plain FlatList is enough for render tests.
jest.mock('react-native-reorderable-list', () => {
  const { FlatList } = require('react-native');
  const reorderItems = (items, from, to) => {
    const next = [...items];
    next.splice(to, 0, ...next.splice(from, 1));
    return next;
  };
  return {
    __esModule: true,
    default: FlatList,
    reorderItems,
    useReorderableDrag: () => () => {},
  };
});

// Native file system: dictionaries are "not installed" in tests.
jest.mock('@dr.pogodin/react-native-fs', () => ({
  DocumentDirectoryPath: '/documents',
  CachesDirectoryPath: '/caches',
  readFile: jest.fn(() => Promise.resolve('')),
  writeFile: jest.fn(() => Promise.resolve()),
  exists: jest.fn(() => Promise.resolve(false)),
  mkdir: jest.fn(() => Promise.resolve()),
  moveFile: jest.fn(() => Promise.resolve()),
  unlink: jest.fn(() => Promise.resolve()),
  downloadFile: jest.fn(() => ({
    jobId: 1,
    promise: Promise.resolve({ jobId: 1, statusCode: 200, bytesWritten: 0 }),
  })),
}));

// Needs real worklets internals; render the row without swipe behavior.
jest.mock('react-native-gesture-handler/ReanimatedSwipeable', () => {
  const React = require('react');
  const Swipeable = React.forwardRef(({ children }, ref) => {
    React.useImperativeHandle(ref, () => ({
      close: () => {},
      openLeft: () => {},
      openRight: () => {},
      reset: () => {},
    }));
    return children;
  });
  return { __esModule: true, default: Swipeable };
});

jest.mock('react-native-bootsplash', () => ({
  __esModule: true,
  default: { hide: jest.fn(() => Promise.resolve()), isVisible: jest.fn() },
}));

jest.mock('@react-native-documents/picker', () => ({
  pick: jest.fn(),
  keepLocalCopy: jest.fn(),
  saveDocuments: jest.fn(),
  isErrorWithCode: () => false,
  errorCodes: { OPERATION_CANCELED: 'OPERATION_CANCELED' },
  types: { allFiles: '*/*', json: 'application/json' },
}));

jest.mock('react-native-share', () => ({
  __esModule: true,
  default: { open: jest.fn(() => Promise.resolve({ success: true })) },
}));

jest.mock('@react-native-community/netinfo', () =>
  require('@react-native-community/netinfo/jest/netinfo-mock.js'),
);

jest.mock('@mhpdev/react-native-speech', () =>
  require('@mhpdev/react-native-speech/jest'),
);

// Native module: scheduling and permissions do nothing in tests.
jest.mock('@notifee/react-native', () => ({
  __esModule: true,
  default: {
    requestPermission: jest.fn(() =>
      Promise.resolve({ authorizationStatus: 1 }),
    ),
    openNotificationSettings: jest.fn(() => Promise.resolve()),
    createChannel: jest.fn(() => Promise.resolve('channel')),
    createTriggerNotification: jest.fn(() => Promise.resolve('id')),
    getNotificationSettings: jest.fn(() =>
      Promise.resolve({ android: { alarm: 1 } }),
    ),
    openAlarmPermissionSettings: jest.fn(() => Promise.resolve()),
    cancelTriggerNotifications: jest.fn(() => Promise.resolve()),
    getInitialNotification: jest.fn(() => Promise.resolve(null)),
    onForegroundEvent: jest.fn(() => () => {}),
    onBackgroundEvent: jest.fn(),
  },
  AlarmType: { SET_AND_ALLOW_WHILE_IDLE: 1, SET_EXACT_AND_ALLOW_WHILE_IDLE: 3 },
  AndroidNotificationSetting: { ENABLED: 1 },
  AndroidImportance: { DEFAULT: 3 },
  AuthorizationStatus: { DENIED: 0, AUTHORIZED: 1 },
  EventType: { PRESS: 1 },
  TriggerType: { TIMESTAMP: 0 },
}));
