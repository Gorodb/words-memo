import { useEffect, useState } from 'react';
import { hasImageFile, imageUri } from '../../features/images/imageFiles';
import { downloadImage, useImageFiles } from '../../features/images/imageSync';
import { currentToken } from '../../features/sync/syncStore';

export type RuleImageState =
  | { status: 'loading' }
  | { status: 'ready'; uri: string }
  /** Not on this phone and not downloadable now (offline, signed out, not uploaded yet). */
  | { status: 'missing' };

/**
 * The local file of a rule image. A missing file is downloaded when signed in;
 * the state updates when it arrives (also from a background sync).
 */
export function useRuleImageUri(id: string): RuleImageState {
  const revision = useImageFiles(s => s.revisions[id] ?? 0);
  const [state, setState] = useState<RuleImageState>({ status: 'loading' });

  useEffect(() => {
    let active = true;
    (async () => {
      if (await hasImageFile(id)) {
        return true;
      }
      const token = currentToken();
      return token ? downloadImage(token, id) : false;
    })().then(
      found =>
        active &&
        setState(
          found ? { status: 'ready', uri: imageUri(id) } : { status: 'missing' },
        ),
      () => active && setState({ status: 'missing' }),
    );
    return () => {
      active = false;
    };
  }, [id, revision]);

  return state;
}
