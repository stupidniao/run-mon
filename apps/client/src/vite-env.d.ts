interface ImportMetaEnv {
  readonly VITE_MAP_STYLE_URL?: string;
  readonly VITE_STORAGE_TARGET?: 'web' | 'native';
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
