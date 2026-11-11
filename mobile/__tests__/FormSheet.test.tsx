import React, { createRef } from 'react';
import { StyleSheet, TextInput } from 'react-native';
import ReactTestRenderer, {
  type ReactTestInstance,
  type ReactTestRenderer as Renderer,
} from 'react-test-renderer';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import {
  FormSheet,
  type FormSheetHandle,
} from '../src/components/formSheet/FormSheet';
import {
  nameForm,
  ruleForm,
  wordForm,
  wordOrRuleForm,
} from '../src/components/formSheet/forms';
import {
  addImages,
  buildResult,
  canSubmit,
} from '../src/components/formSheet/form';
import { pickImages } from '../src/features/images/pickImages';
import { ThemeProvider } from '../src/theme/ThemeProvider';

jest.mock('../src/features/images/pickImages', () => ({
  pickImages: jest.fn(() => Promise.resolve([])),
}));

const metrics = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

async function renderSheet() {
  const ref = createRef<FormSheetHandle>();
  let renderer!: Renderer;
  await ReactTestRenderer.act(() => {
    renderer = ReactTestRenderer.create(
      <SafeAreaProvider initialMetrics={metrics}>
        <ThemeProvider>
          <FormSheet ref={ref} />
        </ThemeProvider>
      </SafeAreaProvider>,
    );
  });
  const root = renderer.root;
  const inputs = () => root.findAll(n => n.type === TextInput);
  const input = (label: string) =>
    inputs().find(n => n.props.accessibilityLabel === label)!;
  const button = (label: string) =>
    root.find(
      (n: ReactTestInstance) =>
        n.props.accessibilityRole === 'button' &&
        n.props.accessibilityLabel === label &&
        typeof n.props.onPress === 'function' &&
        typeof n.type !== 'string',
    );
  const act = (fn: () => unknown) =>
    ReactTestRenderer.act(async () => {
      await fn();
    });
  return { ref, inputs, input, button, act, find: root.find.bind(root) };
}

describe('form logic', () => {
  const fields = [{ key: 'term', required: true }, { key: 'note' }];

  test('required fields gate submit; whitespace does not count', () => {
    expect(canSubmit(fields, { term: '', note: 'x' })).toBe(false);
    expect(canSubmit(fields, { term: '   ', note: '' })).toBe(false);
    expect(canSubmit(fields, { term: 'Haus', note: '' })).toBe(true);
  });

  test('result is trimmed; examples without text are dropped', () => {
    const result = buildResult(fields, { term: ' Haus ', note: '' }, [
      { id: 1, text: '  Das Haus ist groß. ', translation: ' Дом большой. ' },
      { id: 2, text: '   ', translation: 'only a translation' },
      { id: 3, text: '', translation: '' },
    ]);
    expect(result).toEqual({
      values: { term: 'Haus', note: '' },
      examples: [{ text: 'Das Haus ist groß.', translation: 'Дом большой.' }],
      images: [],
    });
  });

  test('picked images are appended once, up to the limit', () => {
    const image = (id: string) => ({ id, width: 1, height: 1 });
    expect(
      addImages([image('a')], [image('a'), image('b'), image('c')], 2),
    ).toEqual([image('a'), image('b')]);
  });
});

describe('FormSheet', () => {
  test('name form: one prefilled input, Save disabled when emptied', async () => {
    const s = await renderSheet();
    const onSubmit = jest.fn();
    await s.act(() =>
      s.ref.current!.open(
        nameForm({
          title: 'Rename folder',
          placeholder: 'Folder name',
          initialValue: 'Travel',
          onSubmit,
        }),
      ),
    );

    expect(s.inputs()).toHaveLength(1);
    expect(s.inputs()[0].props.defaultValue).toBe('Travel');
    expect(() => s.button('+ Add example')).toThrow();
    expect(s.button('Save').props.disabled).toBe(false);

    await s.act(() => s.inputs()[0].props.onChangeText('  '));
    expect(s.button('Save').props.disabled).toBe(true);

    await s.act(() => s.inputs()[0].props.onChangeText('Trips '));
    await s.act(() => s.button('Save').props.onPress());
    expect(onSubmit).toHaveBeenCalledWith('Trips');
  });

  test('word form: requires both fields, adds/removes examples, drops empty ones', async () => {
    const s = await renderSheet();
    const onSubmit = jest.fn();
    await s.act(() =>
      s.ref.current!.open(
        wordForm({ title: 'New word', languageCode: 'de', onSubmit }),
      ),
    );

    expect(s.inputs()).toHaveLength(2);
    expect(s.button('Save').props.disabled).toBe(true);

    await s.act(() => s.input('Word or phrase').props.onChangeText('essen'));
    expect(s.button('Save').props.disabled).toBe(true);
    await s.act(() => s.input('Translation').props.onChangeText('есть'));
    expect(s.button('Save').props.disabled).toBe(false);

    await s.act(() => s.button('+ Add example').props.onPress());
    await s.act(() => s.button('+ Add example').props.onPress());
    await s.act(() => s.button('+ Add example').props.onPress());
    // Each example row has an example and a translation input.
    expect(s.inputs()).toHaveLength(8);

    await s.act(() => s.input('Example 1').props.onChangeText('Wir essen.'));
    await s.act(() =>
      s.input('Example 1 translation').props.onChangeText('Мы едим.'),
    );
    await s.act(() => s.input('Example 2').props.onChangeText('to remove'));
    await s.act(() => s.button('Remove example 2').props.onPress());
    expect(s.inputs()).toHaveLength(6);
    // The old third example (left empty) is now "Example 2".

    await s.act(() => s.button('Save').props.onPress());
    expect(onSubmit).toHaveBeenCalledWith({
      term: 'essen',
      translation: 'есть',
      examples: [{ text: 'Wir essen.', translation: 'Мы едим.' }],
      description: '',
    });
  });

  test('word form: description is hidden behind "+ Add description"', async () => {
    jest.useFakeTimers();
    const s = await renderSheet();
    const onSubmit = jest.fn();
    await s.act(() =>
      s.ref.current!.open(
        wordForm({ title: 'New word', languageCode: 'de', onSubmit }),
      ),
    );
    expect(s.inputs().map(i => i.props.accessibilityLabel)).toEqual([
      'Word or phrase',
      'Translation',
    ]);
    await s.act(() => s.button('+ Add description').props.onPress());
    await s.act(async () => {
      jest.advanceTimersByTime(150);
    });
    expect(() => s.button('+ Add description')).toThrow();
    expect(s.button('+ Add example')).toBeTruthy();

    await s.act(() => s.input('Word or phrase').props.onChangeText('essen'));
    await s.act(() => s.input('Translation').props.onChangeText('есть'));
    await s.act(() =>
      s.input('Description').props.onChangeText(' **isst**, aß \n'),
    );
    await s.act(() => s.button('Save').props.onPress());
    expect(onSubmit).toHaveBeenCalledWith({
      term: 'essen',
      translation: 'есть',
      examples: [],
      description: '**isst**, aß',
    });
    jest.useRealTimers();
  });

  test('word or rule: the switch swaps the form and its submit', async () => {
    jest.useFakeTimers();
    const s = await renderSheet();
    const onWord = jest.fn();
    const onRule = jest.fn();
    await s.act(() =>
      s.ref.current!.open(
        wordOrRuleForm({
          word: wordForm({
            title: 'New word',
            languageCode: 'de',
            onSubmit: onWord,
          }),
          rule: ruleForm({ title: 'New rule', onSubmit: onRule }),
        }),
      ),
    );
    expect(s.input('Word or phrase')).toBeTruthy();

    const tab = (label: string) =>
      s.find(
        n =>
          n.props.accessibilityRole === 'tab' &&
          n.props.accessibilityLabel === label,
      );
    await s.act(() => tab('Rule').props.onPress());
    await s.act(async () => {
      jest.advanceTimersByTime(150);
    });
    expect(s.inputs().map(i => i.props.accessibilityLabel)).toEqual([
      'Title',
      'Rule',
    ]);
    // A large multiline text area, not a one-line field.
    expect(s.input('Rule').props.multiline).toBe(true);
    expect(StyleSheet.flatten(s.input('Rule').props.style).minHeight).toBe(220);
    expect(s.button('Save').props.disabled).toBe(true);
    expect(() => s.button('+ Add example')).toThrow();

    await s.act(() => s.input('Rule').props.onChangeText(' haben + **PII** '));
    // The title is required too.
    expect(s.button('Save').props.disabled).toBe(true);
    await s.act(() => s.input('Title').props.onChangeText(' Perfekt '));
    await s.act(() => s.button('Save').props.onPress());
    expect(onRule).toHaveBeenCalledWith({
      title: 'Perfekt',
      text: 'haben + **PII**',
      images: [],
    });
    expect(onWord).not.toHaveBeenCalled();
    jest.useRealTimers();
  });

  test('rule form: images are kept, added and removed', async () => {
    const picked = { id: 'new-img', width: 30, height: 20 };
    jest.mocked(pickImages).mockResolvedValueOnce([picked]);
    const s = await renderSheet();
    const onSubmit = jest.fn();
    const old = { id: 'old-img', width: 10, height: 10 };
    await s.act(() =>
      s.ref.current!.open(
        ruleForm({
          title: 'Edit rule',
          initial: { title: 'T', text: 'x', images: [old] },
          onSubmit,
        }),
      ),
    );
    await s.act(() => s.button('+ Add image').props.onPress());
    expect(pickImages).toHaveBeenCalledWith(19);
    await s.act(() => s.button('Remove image 1').props.onPress());
    await s.act(() => s.button('Save').props.onPress());
    expect(onSubmit).toHaveBeenCalledWith({
      title: 'T',
      text: 'x',
      images: [picked],
    });
  });

  test('edit word form is prefilled, including examples', async () => {
    const s = await renderSheet();
    await s.act(() =>
      s.ref.current!.open(
        wordForm({
          title: 'Edit word',
          languageCode: 'de',
          initial: {
            term: 'das Essen',
            translation: 'еда',
            examples: [
              { text: 'Das Essen ist fertig.', translation: 'Еда готова.' },
            ],
            description: '# Food',
          },
          onSubmit: jest.fn(),
        }),
      ),
    );
    expect(s.inputs().map(i => i.props.defaultValue)).toEqual([
      'das Essen',
      'еда',
      'Das Essen ist fertig.',
      'Еда готова.',
      '# Food',
    ]);
    expect(() => s.button('+ Add description')).toThrow();
  });

  test('inputs are uncontrolled and reset on every open', async () => {
    const s = await renderSheet();
    const open = (initialValue: string) =>
      s.act(() =>
        s.ref.current!.open(
          nameForm({
            title: 'Rename',
            placeholder: 'Name',
            initialValue,
            onSubmit: jest.fn(),
          }),
        ),
      );

    await open('First');
    await s.act(() => s.inputs()[0].props.onChangeText('Fir st'));
    // Regression: a controlled `value` makes the cursor jump while typing
    // in the middle of the text on Android.
    expect(s.inputs()[0].props.value).toBeUndefined();
    expect(s.button('Save').props.disabled).toBe(false);

    await open('Second');
    expect(s.inputs()).toHaveLength(1);
    expect(s.inputs()[0].props.defaultValue).toBe('Second');
  });

  test('example inputs keep a fixed defaultValue while typing', async () => {
    const s = await renderSheet();
    await s.act(() =>
      s.ref.current!.open(
        wordForm({
          title: 'New word',
          languageCode: 'de',
          onSubmit: jest.fn(),
        }),
      ),
    );
    await s.act(() => s.button('+ Add example').props.onPress());
    await s.act(() => s.input('Example 1').props.onChangeText('Wir es|sen'));
    // A defaultValue that follows the text is sent to the native field like
    // a controlled value (cursor jumps on Android).
    expect(s.input('Example 1').props.defaultValue).toBe('');
    expect(s.input('Example 1').props.value).toBeUndefined();
  });

  test('suggestions: shown for the focused field; picking sets fields', async () => {
    jest.useFakeTimers();
    const s = await renderSheet();
    const load = jest.fn(async (text: string) =>
      text.length >= 2
        ? [{ key: '1', title: 'der Apfel, die Äpfel', subtitle: 'яблоко' }]
        : [],
    );
    await s.act(() =>
      s.ref.current!.open({
        title: 'New word',
        fields: [
          {
            key: 'term',
            label: 'Word',
            suggestions: {
              load,
              onPick: item => ({ term: item.title, translation: 'яблоко' }),
            },
          },
          { key: 'translation', label: 'Translation' },
        ],
        onSubmit: jest.fn(),
      }),
    );
    await s.act(() => s.input('Word').props.onFocus());
    await s.act(() => s.input('Word').props.onChangeText('Apf'));
    await s.act(async () => {
      jest.advanceTimersByTime(250);
    });
    expect(load).toHaveBeenLastCalledWith('Apf', {
      term: 'Apf',
      translation: '',
    });

    await s.act(() =>
      s.button('Suggestion der Apfel, die Äpfel').props.onPress(),
    );
    expect(s.input('Word').props.defaultValue).toBe('der Apfel, die Äpfel');
    expect(s.input('Translation').props.defaultValue).toBe('яблоко');
    expect(() => s.button('Suggestion der Apfel, die Äpfel')).toThrow();
    jest.useRealTimers();
  });
});
