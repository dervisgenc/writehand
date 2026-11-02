import { z } from 'zod';

import { TONES, type Operation } from './actions';
import { targetLanguageSchema, UI_LANGUAGE_PREFERENCES } from './languages';
import { DEFAULT_TEXT_STYLE, textStyleSchema } from './text-style';

/**
 * Preferences persisted on the device. Email, context, source text, preview and undo
 * data are never added to this record.
 */
export const SETTINGS_SCHEMA_VERSION = 5;

export const THEMES = ['system', 'light', 'dark'] as const;
export type Theme = (typeof THEMES)[number];

/** Email environments the extension can be enabled on. */
export const SITE_IDS = ['outlook-web', 'gmail-web'] as const;
export type SiteId = (typeof SITE_IDS)[number];

/** Maximum number of languages featured in the "Translate" menu and the language picker. */
export const MAX_FAVORITE_LANGUAGES = 10;
/** Upper limit for the standing instruction added to every generation. */
export const MAX_WRITING_INSTRUCTIONS = 1_000;
/** Upper limit for the standing instruction of one operation, added after the general one. */
export const MAX_OPERATION_INSTRUCTIONS = 500;

const siteEnabledSchema = z
  .object({
    'outlook-web': z.boolean(),
    'gmail-web': z.boolean(),
  })
  .strict();

/** The per-site switch of schema versions 1 to 3, which knew only Outlook on the web. */
const legacySiteEnabledSchema = z.object({ 'outlook-web': z.boolean() }).strict();

const operationInstructionSchema = z.string().max(MAX_OPERATION_INSTRUCTIONS);
const operationInstructionsSchema = z
  .object({
    revise: operationInstructionSchema,
    translate: operationInstructionSchema,
    reply: operationInstructionSchema,
    compose: operationInstructionSchema,
  })
  .strict() satisfies z.ZodType<Record<Operation, string>>;
export type OperationInstructions = z.infer<typeof operationInstructionsSchema>;

const favoriteLanguagesSchema = z
  .array(targetLanguageSchema)
  .max(MAX_FAVORITE_LANGUAGES)
  .refine((languages) => new Set(languages).size === languages.length);

export const settingsSchema = z
  .object({
    schemaVersion: z.literal(SETTINGS_SCHEMA_VERSION),
    revision: z.number().int().positive(),
    uiLanguage: z.enum(UI_LANGUAGE_PREFERENCES),
    targetLanguage: targetLanguageSchema,
    favoriteLanguages: favoriteLanguagesSchema,
    /** Writing preference the user wants applied to every generation. */
    writingInstructions: z.string().max(MAX_WRITING_INSTRUCTIONS),
    /** Writing preferences for one operation each, such as how freely to translate (added in version 5). */
    operationInstructions: operationInstructionsSchema,
    /** The font results are written to the draft in; `null` keeps the draft's formatting (added in version 5). */
    textStyle: textStyleSchema.nullable(),
    tone: z.enum(TONES),
    theme: z.enum(THEMES),
    siteEnabled: siteEnabledSchema,
    onboardingSeen: z.boolean(),
    /**
     * Whether to check for a new helper app version. When on, the helper app asks GitHub for
     * the latest version at most once a day (added in schema version 3).
     */
    checkHelperUpdates: z.boolean(),
  })
  .strict();

export type Settings = z.infer<typeof settingsSchema>;

/** Version 4 record: differs from version 5 only by the operation instructions and the text style. */
export const settingsV4Schema = settingsSchema
  .omit({ operationInstructions: true, textStyle: true })
  .extend({ schemaVersion: z.literal(4) })
  .strict();

/** Version 3 record: differs from version 4 only by the switch for Gmail, which it does not have. */
export const settingsV3Schema = settingsV4Schema
  .extend({ schemaVersion: z.literal(3), siteEnabled: legacySiteEnabledSchema })
  .strict();

/** Version 2 record: differs from version 3 only by the missing update check preference. */
export const settingsV2Schema = settingsV3Schema
  .omit({ checkHelperUpdates: true })
  .extend({ schemaVersion: z.literal(2) })
  .strict();

/** Version 1 record; only read and migrated to the current version. Fixed to that version's languages. */
export const settingsV1Schema = z
  .object({
    schemaVersion: z.literal(1),
    revision: z.number().int().positive(),
    uiLanguage: z.enum(['tr', 'en']),
    targetLanguage: z.enum(['tr', 'en', 'de', 'fr', 'es']),
    tone: z.enum(TONES),
    theme: z.enum(THEMES),
    siteEnabled: legacySiteEnabledSchema,
    onboardingSeen: z.boolean(),
  })
  .strict();

export const DEFAULT_FAVORITE_LANGUAGES = Object.freeze(['en', 'tr', 'de', 'fr', 'es']);

export const DEFAULT_SETTINGS: Settings = Object.freeze({
  schemaVersion: SETTINGS_SCHEMA_VERSION,
  revision: 1,
  uiLanguage: 'auto',
  targetLanguage: 'en',
  favoriteLanguages: [...DEFAULT_FAVORITE_LANGUAGES],
  writingInstructions: '',
  operationInstructions: Object.freeze({ revise: '', translate: '', reply: '', compose: '' }),
  textStyle: DEFAULT_TEXT_STYLE,
  tone: 'neutral',
  theme: 'system',
  siteEnabled: Object.freeze({ 'outlook-web': true, 'gmail-web': true }),
  onboardingSeen: false,
  checkHelperUpdates: true,
});

/** Fields the user can change. Schema and revision fields never come from the client. */
export const settingsChangesSchema = settingsSchema
  .pick({
    uiLanguage: true,
    targetLanguage: true,
    favoriteLanguages: true,
    writingInstructions: true,
    operationInstructions: true,
    textStyle: true,
    tone: true,
    theme: true,
    siteEnabled: true,
    onboardingSeen: true,
    checkHelperUpdates: true,
  })
  .partial()
  .strict();

export type SettingsChanges = z.infer<typeof settingsChangesSchema>;
