/// <reference types="svelte" />
/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_APP_TITLE: string;
  readonly VITE_ISSUE_LABEL: string;
  readonly VITE_APP_REPOSITORY: string;
  readonly VITE_KEENETIC: boolean;
}
