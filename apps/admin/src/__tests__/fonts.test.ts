import { describe, expect, it, vi } from 'vitest';
import { allFaces, textStyle, typography, type TypeToken } from '@boro/tokens';
import { ADMIN_FAMILIES, ADMIN_FONT_FILES, adminFontFaces, registerAdminFonts } from '../fonts';

const TOKENS = Object.keys(typography) as TypeToken[];

describe('admin web fonts', () => {
  it('registers exactly the faces the tokens table lists for the admin families', () => {
    expect(Object.keys(ADMIN_FONT_FILES).sort()).toEqual([...allFaces(ADMIN_FAMILIES)].sort());
  });

  it('has a file for every face a type token resolves to, in Latin and in Bangla', () => {
    const emitted = new Set(
      TOKENS.flatMap((token) => [
        textStyle(token, 'latin').fontFamily,
        textStyle(token, 'bangla').fontFamily,
      ]),
    );
    // Only the families the admin draws with. The reading serifs are learner-only, and
    // the mono face is not bundled (`fonts.ts`).
    const adminFaces = [...emitted].filter((face) =>
      ADMIN_FAMILIES.some((family) => face.startsWith(`${family}_`)),
    );
    expect(adminFaces.length).toBeGreaterThan(0);
    for (const face of adminFaces) expect(ADMIN_FONT_FILES[face]).toBeTruthy();
    // Every token the admin screens use resolves into those families.
    for (const token of ['title-l', 'title-m', 'title-s', 'body-l', 'body-m', 'body-s'] as const) {
      for (const script of ['latin', 'bangla'] as const) {
        expect(ADMIN_FONT_FILES[textStyle(token, script).fontFamily]).toBeTruthy();
      }
    }
    for (const token of ['label-l', 'label-m', 'label-s', 'display-m', 'ipa'] as const) {
      expect(ADMIN_FONT_FILES[textStyle(token).fontFamily]).toBeTruthy();
    }
  });

  it('declares each face at its own weight, so the browser never fakes a bold', () => {
    const faces = adminFontFaces();
    expect(faces.find((f) => f.name === 'Inter_600SemiBold')?.weight).toBe('600');
    expect(faces.find((f) => f.name === 'HindSiliguri_400Regular')?.weight).toBe('400');
    expect(faces.find((f) => f.name === 'BalooDa2_700Bold')?.weight).toBe('700');
    for (const face of faces) {
      expect(face.name.split('_')[1]?.startsWith(face.weight)).toBe(true);
      expect(face.url.length).toBeGreaterThan(0);
    }
  });

  it('adds every face to document.fonts with swap', () => {
    const added: { family: string; source: string; descriptors: FontFaceDescriptors }[] = [];
    class FakeFontFace {
      constructor(family: string, source: string, descriptors: FontFaceDescriptors) {
        added.push({ family, source, descriptors });
      }
    }
    vi.stubGlobal('FontFace', FakeFontFace);
    const fonts = { add: vi.fn() };
    const doc = { fonts } as unknown as Document;

    const count = registerAdminFonts(doc);

    expect(count).toBe(Object.keys(ADMIN_FONT_FILES).length);
    expect(fonts.add).toHaveBeenCalledTimes(count);
    expect(added.map((a) => a.family).sort()).toEqual(Object.keys(ADMIN_FONT_FILES).sort());
    for (const a of added) {
      expect(a.source).toBe(`url(${ADMIN_FONT_FILES[a.family]})`);
      expect(a.descriptors.display).toBe('swap');
    }
  });

  it('does nothing where the Font Loading API is missing', () => {
    vi.stubGlobal('FontFace', undefined);
    expect(registerAdminFonts({} as Document)).toBe(0);
  });
});
