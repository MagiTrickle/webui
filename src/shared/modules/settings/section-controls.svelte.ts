import { getContext, setContext, type Snippet } from "svelte";

import type { ContextAction } from "../../components/layout/ToolbarContextAction.svelte";

export type SectionControls = {
  canSave: boolean;
  dirty: boolean;
  /** Confirm before any section is written; runtime changes run last. */
  prepareSave?: () => Promise<boolean>;
  saveLast?: boolean;
  validationMessage?: string;
  toolbarFeedback?: Snippet;
  dialog?: Snippet;
  /** Release the overlay if a completed write still needs background checks. */
  onSave: (onBackground: () => void) => Promise<void>;
  addLabel?: string;
  canAdd?: boolean;
  onAdd?: () => void;
  contextAction?: ContextAction;
  hideSave?: boolean;
  hideImport?: boolean;
  exportAction?: { label: string; disabled: boolean; onclick: () => void };
};
export type SettingsSection = {
  element: HTMLElement;
  controls: () => SectionControls;
};
const SETTINGS_SECTIONS = Symbol("settings-sections");
type RegisterSection = (section: SettingsSection) => () => void;

export function initSettingsSections() {
  let sections = $state.raw<SettingsSection[]>([]);
  setContext<RegisterSection>(SETTINGS_SECTIONS, (section) => {
    sections = [...sections, section];
    return () => {
      sections = sections.filter((item) => item !== section);
    };
  });
  return {
    get sections() {
      return sections;
    },
  };
}

// Each section owns its draft and API write. The page coordinates one Save
// across all dirty sections; generic builds never import Keenetic code.
export function settingsSection() {
  const register = getContext<RegisterSection>(SETTINGS_SECTIONS);
  return (element: HTMLElement, controls: () => SectionControls) => ({
    destroy: register({ element, controls }),
  });
}
