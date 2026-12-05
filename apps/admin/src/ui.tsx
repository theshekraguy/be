/**
 * The admin's shared pieces: form controls, tables, the page header and the
 * retry line. Every screen drew these itself, five slightly different ways; one
 * definition keeps the spacing, borders and type the same on every screen and in
 * both themes. Values come from `@boro/tokens` only.
 */
import type { CSSProperties, ReactNode } from 'react';
import { layout, radius, textStyle } from '@boro/tokens';
import { Box, Button, HStack, Stack, Text, spaceAt, useTheme } from '@boro/ui';
import { copy } from './copy';
import { shortId } from './quality';

/**
 * `ipa` draws pronunciation in the IPA face — Inter's phonetic coverage is incomplete
 * (`04 §4.1`). `bangla` takes the Bangla face and `lineHeightBn` (CLAUDE.md §8).
 */
export type ControlScript = 'latin' | 'bangla' | 'ipa';

/** An `<input>`, `<select>` or `<textarea>`, painted from the theme. */
export function useControlStyle(script: ControlScript = 'latin'): CSSProperties {
  const theme = useTheme();
  const face = script === 'ipa' ? textStyle('ipa') : textStyle('body-l', script);
  return {
    boxSizing: 'border-box',
    width: '100%',
    color: theme.colors['text/primary'],
    backgroundColor: theme.colors['bg/surface'],
    borderColor: theme.colors['border/strong'],
    // The same 1px hairline `Box` paints for `borderColor`.
    borderWidth: 1,
    borderStyle: 'solid',
    borderRadius: radius.md,
    paddingLeft: spaceAt(4),
    paddingRight: spaceAt(4),
    minHeight: layout.minTouchTarget,
    fontFamily: face.fontFamily,
    fontSize: face.fontSize,
    lineHeight: `${face.lineHeight}px`,
  };
}

export interface TableStyles {
  /** The scrolling frame: only a very narrow window scrolls sideways. */
  readonly frame: CSSProperties;
  readonly table: CSSProperties;
  readonly head: CSSProperties;
  readonly cell: CSSProperties;
}

/** One look for every admin table: a framed card, a sunken header row, hairline rows. */
export function useTableStyles(): TableStyles {
  const theme = useTheme();
  const base: CSSProperties = {
    textAlign: 'left',
    verticalAlign: 'middle',
    paddingTop: spaceAt(3),
    paddingBottom: spaceAt(3),
    paddingLeft: spaceAt(4),
    paddingRight: spaceAt(4),
    whiteSpace: 'nowrap',
  };
  return {
    frame: {
      overflowX: 'auto',
      width: '100%',
      boxSizing: 'border-box',
      borderWidth: 1,
      borderStyle: 'solid',
      borderColor: theme.colors['border/hairline'],
      borderRadius: radius.md,
      backgroundColor: theme.colors['bg/surface'],
    },
    table: { borderCollapse: 'collapse', width: '100%' },
    head: {
      ...base,
      backgroundColor: theme.colors['bg/surface-sunken'],
      borderBottom: `1px solid ${theme.colors['border/strong']}`,
    },
    cell: { ...base, borderBottom: `1px solid ${theme.colors['border/hairline']}` },
  };
}

/** A column header's words. */
export function HeaderText({ children }: { readonly children: string }): ReactNode {
  return (
    <Text token="label-m" color="text/secondary">
      {children}
    </Text>
  );
}

/**
 * An id shortened to its first characters, so a UUID column does not push the
 * table wide. The full id is the hover title; the expanded row or the detail shows it
 * whole, for copying.
 */
export function ShortId({
  id,
  shown = shortId(id),
}: {
  readonly id: string;
  /** The shortened text; the first characters unless the screen says otherwise. */
  readonly shown?: string;
}): ReactNode {
  return (
    <span title={id}>
      <Text token="body-m">{shown}</Text>
    </span>
  );
}

/** The screen's title and, when it helps, one line on what the screen is for. */
export function PageHeader({
  title,
  description,
}: {
  readonly title: string;
  readonly description?: string;
}): ReactNode {
  return (
    <Stack gap={1}>
      <Text token="title-l" accessibilityRole="header">
        {title}
      </Text>
      {description !== undefined ? (
        <Text token="body-m" color="text/secondary">
          {description}
        </Text>
      ) : null}
    </Stack>
  );
}

export function ErrorRetry({ onRetry }: { readonly onRetry: () => void }): ReactNode {
  return (
    <Stack gap={3} align="flex-start">
      <Text token="body-m">{copy.unexpected}</Text>
      {/* `Button` stretches across a column; a row keeps it its own width. */}
      <HStack>
        <Button label={copy.retry} variant="secondary" onPress={onRetry} />
      </HStack>
    </Stack>
  );
}

/**
 * A refusal the reviewer can act on: what happened, then each thing to fix, one
 * per line. Announced as an alert. Used for `WORD_NOT_READY` (NQ5) in the word
 * editor and on Content status, so the same refusal reads the same in both places.
 */
export function ProblemBox({
  message,
  lines = [],
  listLabel,
}: {
  readonly message: string;
  readonly lines?: readonly string[];
  /** The list's accessible name; the message when not given. */
  readonly listLabel?: string;
}): ReactNode {
  return (
    <div role="alert" style={{ whiteSpace: 'normal' }}>
      <Box background="danger/tint" borderRadius="md" padding={4}>
        <Stack gap={2}>
          <Text token="body-m" color="danger/text">
            {message}
          </Text>
          {lines.length > 0 ? (
            <ul aria-label={listLabel ?? message} style={{ margin: 0, paddingLeft: spaceAt(6) }}>
              {lines.map((line) => (
                <li key={line}>
                  <Text token="body-m">{line}</Text>
                </li>
              ))}
            </ul>
          ) : null}
        </Stack>
      </Box>
    </div>
  );
}
