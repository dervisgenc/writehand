import type { Operation, Theme } from '@writehand/contracts';

/** Which standing instruction the form edits: the general one or one operation's own. */
export type InstructionScope = 'general' | Operation;

/** Text of the shared settings form: languages, standing writing instructions, text style and preferences. */
export interface SettingsFormText {
  readonly languagesTitle: string;
  readonly languagesDescription: string;
  readonly uiLanguage: string;
  /** The "Automatic" option; languages are shown by their native names (`UI_LANGUAGE_NAMES`). */
  readonly uiLanguageAuto: string;
  readonly targetLanguage: string;
  readonly targetLanguageHint: string;
  readonly favoriteLanguages: string;
  readonly favoriteLanguagesHint: string;
  readonly addLanguage: string;
  readonly removeLanguage: (language: string) => string;
  readonly favoritesFull: string;
  readonly instructionsTitle: string;
  readonly instructionsDescription: string;
  /** Label of the choice between the general instruction and the operations' own; operations use `UiText.operations`. */
  readonly instructionScope: string;
  readonly instructionScopeGeneral: string;
  /** Read by screen readers after a choice whose instruction is filled in. */
  readonly instructionScopeFilled: string;
  readonly instructionsLabel: string;
  readonly instructionsPlaceholder: Readonly<Record<InstructionScope, string>>;
  readonly instructionsExamplesLabel: string;
  readonly instructionsExamples: Readonly<Record<InstructionScope, readonly string[]>>;
  readonly instructionsCount: (count: number, limit: number) => string;
  readonly textStyleTitle: string;
  readonly textStyleDescription: string;
  readonly textFont: string;
  /** The choice that sets no font, so the text takes the formatting of where it is written. */
  readonly textFontDraft: string;
  readonly textFontDraftHint: string;
  readonly textSize: string;
  /** A sentence shown in the chosen font. */
  readonly textStyleSample: string;
  readonly preferencesTitle: string;
  readonly preferencesDescription: string;
  readonly tone: string;
  readonly theme: string;
  readonly themeOptions: Readonly<Record<Theme, string>>;
  readonly themeHint: string;
  readonly defaultsNote: string;
}
