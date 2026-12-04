import { describe, expect, it } from 'vitest';
import { EMPTY_NOTE_DOC } from '@boro/schemas';
import { plainDoc } from '../sync';
import {
  MARK_LABEL,
  TOOLBAR,
  folderNameOf,
  headingOf,
  previewOf,
  saveStatusKey,
  seedOf,
} from '../view';

const doc = {
  type: 'doc',
  content: [{ type: 'paragraph', content: [{ type: 'text', text: 'x' }] }],
};

const note = (patch: Record<string, unknown> = {}) => ({
  id: 'n1',
  folderId: 'f1',
  title: 'T',
  bodyRich: JSON.stringify(doc),
  bodyPlain: 'x',
  clientUpdatedAt: '2026-12-05T09:00:00.000Z',
  sortAt: 1,
  deleted: false,
  ...patch,
});

describe('the Notebook view helpers', () => {
  it('previews a note on one line, blank lines dropped', () => {
    expect(previewOf('one\n\n  two  \n')).toBe('one · two');
    expect(previewOf('')).toBe('');
  });

  it('heads a row with its title, or nothing for untitled', () => {
    expect(headingOf({ title: 'Tense' })).toBe('Tense');
    expect(headingOf({ title: '   ' })).toBeNull();
    expect(headingOf({ title: null })).toBeNull();
  });

  it('names a folder by id', () => {
    const folders = [{ id: 'f1', name: 'Grammar', ordinal: 0, createdAt: 0 }];
    expect(folderNameOf(folders, 'f1')).toBe('Grammar');
    expect(folderNameOf(folders, 'gone')).toBeNull();
    expect(folderNameOf(folders, null)).toBeNull();
  });

  it('seeds the editor from a note, a blank, or a note not yet downloaded', () => {
    expect(seedOf(null)).toEqual({
      draft: { title: '', doc: EMPTY_NOTE_DOC, folderId: null },
      bodyEditable: true,
    });
    expect(seedOf(note())).toEqual({
      draft: { title: 'T', doc, folderId: 'f1' },
      bodyEditable: true,
    });
    expect(seedOf(note({ bodyRich: null, bodyPlain: 'a\nb', title: null }))).toEqual({
      draft: { title: '', doc: plainDoc('a\nb'), folderId: 'f1' },
      bodyEditable: false,
    });
    // A stored body that is not a document (or not JSON) shows its plain text.
    expect(seedOf(note({ bodyRich: '{}', bodyPlain: 'p' })).draft.doc).toEqual(plainDoc('p'));
    expect(seedOf(note({ bodyRich: 'not json', bodyPlain: 'p' })).draft.doc).toEqual(plainDoc('p'));
  });

  it('has a status line for every save state but idle', () => {
    expect(saveStatusKey('idle')).toBeNull();
    expect(saveStatusKey('saving')).toBe('notebook.saving');
    expect(saveStatusKey('saved')).toBe('notebook.saved');
    expect(saveStatusKey('failed')).toBe('notebook.saveFailed');
    expect(saveStatusKey('too_long')).toBe('notebook.tooLong');
  });

  it('lists the three marks then the list button', () => {
    expect(TOOLBAR.map((t) => (t.kind === 'mark' ? t.mark : t.kind))).toEqual([
      'bold',
      'italic',
      'highlight',
      'bullet',
    ]);
    expect(Object.keys(MARK_LABEL)).toEqual(['bold', 'italic', 'highlight']);
  });
});
