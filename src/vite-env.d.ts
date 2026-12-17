/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_ATOMIC_WRITES?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

