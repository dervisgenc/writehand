import { DEFAULT_SETTINGS, type Settings, type SettingsChanges } from '@writehand/contracts';
import { tr } from '@writehand/locales';
import { provideUiText, SettingsForm } from '@writehand/ui';
import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { defineComponent, h, ref, type Component } from 'vue';

/** Mounts the form like the settings pages do: every change is applied to the shown settings. */
function form(initial: Settings = DEFAULT_SETTINGS) {
  const changes: SettingsChanges[] = [];
  const settings = ref<Settings>(initial);
  const Host = defineComponent({
    setup() {
      provideUiText(ref(tr.ui));
      return () =>
        h(SettingsForm as Component, {
          settings: settings.value,
          text: tr.options,
          onChange: (change: SettingsChanges) => {
            changes.push(change);
            settings.value = { ...settings.value, ...change };
          },
        });
    },
  });
  const wrapper = mount(Host);
  /** The control a label names, as a user finds it. */
  const labeled = (label: string) => {
    const id = wrapper
      .findAll('label')
      .find((element) => element.text() === label)
      ?.attributes('for');
    return wrapper.get(`[id="${id}"]`);
  };
  return { wrapper, labeled, changes, settings };
}

describe('SettingsForm', () => {
  it("edits the general instruction or an operation's own, each within its limit, and marks the filled ones", async () => {
    const { wrapper, settings } = form();
    const textarea = wrapper.get('textarea');
    expect(textarea.attributes('maxlength')).toBe('1000');
    await textarea.setValue('Kurumsal yaz.');

    await wrapper.get('input[type=radio][value=translate]').setValue(true);
    expect((textarea.element as HTMLTextAreaElement).value).toBe('');
    expect(textarea.attributes('maxlength')).toBe('500');
    expect(textarea.attributes('placeholder')).toBe(tr.options.instructionsPlaceholder.translate);
    await wrapper.findAll('.ew-settings-form__examples button')[0]!.trigger('click');

    expect(settings.value.writingInstructions).toBe('Kurumsal yaz.');
    expect(settings.value.operationInstructions).toEqual({
      ...DEFAULT_SETTINGS.operationInstructions,
      translate: tr.options.instructionsExamples.translate[0],
    });
    const filled = wrapper
      .findAll('.ew-segmented__option')
      .filter((option) => option.find('.ew-settings-form__filled').exists())
      .map((option) => option.get('input').attributes('value'));
    expect(filled).toEqual(['general', 'translate']);
    wrapper.unmount();
  });

  it('sets the font and size, keeps the size when only the font changes, and can keep the draft’s formatting', async () => {
    const { wrapper, labeled, changes, settings } = form();
    const font = labeled(tr.options.textFont);
    const size = labeled(tr.options.textSize);
    expect(wrapper.get('.ew-settings-form__sample').attributes('style')).toContain('font-size: 12pt');

    await size.setValue('14');
    await font.setValue('arial');
    expect(settings.value.textStyle).toEqual({ font: 'arial', size: 14 });

    await font.setValue('');
    expect(changes.at(-1)).toEqual({ textStyle: null });
    expect(size.attributes('disabled')).toBeDefined();
    expect(wrapper.find('.ew-settings-form__sample').exists()).toBe(false);
    expect(wrapper.text()).toContain(tr.options.textFontDraftHint);
    wrapper.unmount();
  });
});
