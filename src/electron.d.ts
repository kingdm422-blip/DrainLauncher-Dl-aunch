export {};
declare global {
  interface ModpackProfile {
    name: string; gameVersion: string; loaders: Record<string, string>; instancePath: string; profileDir: string;
  }
  interface Window {
    drain?: {
      platform: string; version: string;
      window: { minimize: () => void; toggleMaximize: () => void; close: () => void };
      modrinth: {
        search: (query: string, type: any) => Promise<{ hits: ModrinthProject[] }>;
        install: (projectId: string, type: any, gameDirectory?: string, opts?: any) => Promise<any>;
      };
      game: {
        chooseFolder: () => Promise<string | null>;
        installed?: (gameDirectory?: string) => Promise<string[]>;
        versions: () => Promise<any>;
        installVersion: (id: string, gameDirectory?: string) => Promise<any>;
        play: (input: any) => Promise<any>;
      };
      modpacks: {
        list: () => Promise<ModpackProfile[]>;
        create: (input: { name: string; gameVersion: string; loader: "vanilla" | "fabric"; gameDirectory?: string }) => Promise<ModpackProfile>;
        files: (instancePath: string) => Promise<{ mods: string[]; resourcepacks: string[]; shaderpacks: string[] }>;
        removeFile: (instancePath: string, folder: string, fileName: string) => Promise<{ ok: boolean }>;
        delete: (profileDir: string) => Promise<{ ok: boolean }>;
        openFolder: (instancePath: string) => Promise<void>;
        play: (input: any) => Promise<any>;
      };
    };
  }
  interface ModrinthProject { project_id: string; slug: string; title: string; description: string; downloads: number; icon_url?: string; author: string; categories?: string[]; latest_version?: string; }
}
