import { z } from 'zod';

/**
 * The font Writehand writes a result in when it fills the draft. Without one, the result takes
 * on whatever formatting surrounds the place it is written, such as a pasted passage or the
 * quoted earlier mail. A selection inside a sentence is never styled: it keeps the formatting
 * of the sentence around it.
 */
export const TEXT_FONTS = [
  'aptos',
  'calibri',
  'arial',
  'segoe-ui',
  'verdana',
  'georgia',
  'times-new-roman',
] as const;
export type TextFont = (typeof TEXT_FONTS)[number];

export interface TextFontFace {
  /** Shown in the settings; font names are not translated. */
  readonly name: string;
  /** CSS font stack. The fallbacks are fonts recipients commonly have. */
  readonly family: string;
}

export const TEXT_FONT_FACES: Readonly<Record<TextFont, TextFontFace>> = {
  // Outlook on the web's own stack for its default font; it carries Aptos as a web font.
  aptos: {
    name: 'Aptos',
    family: 'Aptos, Aptos_EmbeddedFont, Aptos_MSFontService, Calibri, Helvetica, sans-serif',
  },
  calibri: { name: 'Calibri', family: 'Calibri, Carlito, Helvetica, Arial, sans-serif' },
  arial: { name: 'Arial', family: 'Arial, Helvetica, sans-serif' },
  'segoe-ui': { name: 'Segoe UI', family: "'Segoe UI', Tahoma, Helvetica, Arial, sans-serif" },
  verdana: { name: 'Verdana', family: 'Verdana, Geneva, sans-serif' },
  georgia: { name: 'Georgia', family: "Georgia, 'Times New Roman', serif" },
  'times-new-roman': { name: 'Times New Roman', family: "'Times New Roman', Times, serif" },
};

/** Font sizes in points, as mail apps offer them. */
export const TEXT_SIZES = [10, 11, 12, 14] as const;
export type TextSize = (typeof TEXT_SIZES)[number];

export const textStyleSchema = z
  .object({
    font: z.enum(TEXT_FONTS),
    size: z.literal(TEXT_SIZES),
  })
  .strict();
export type TextStyle = z.infer<typeof textStyleSchema>;

/** The default of Outlook on the web and the new Outlook. */
export const DEFAULT_TEXT_STYLE: TextStyle = Object.freeze({ font: 'aptos', size: 12 });
