import { app, BrowserWindow, Menu, ipcMain, dialog, shell } from "electron";
import path from "node:path";
import os from "node:os";
import fs from "node:fs/promises";
import { inflateRawSync } from "node:zlib";
import { createHash } from "node:crypto";
import { spawn } from "node:child_process";

const API = "https://api.modrinth.com/v2";
const USER_AGENT = "DrainLauncher/0.3.4 (desktop launcher)";
const MOJANG_MANIFEST = "https://piston-meta.mojang.com/mc/game/version_manifest_v2.json";

type ProjectType = "mod" | "modpack" | "resourcepack" | "shader";

function gameDir() {
  if (process.platform === "win32") return path.join(process.env.APPDATA || path.join(os.homedir(), "AppData", "Roaming"), ".minecraft");
  if (process.platform === "darwin") return path.join(os.homedir(), "Library", "Application Support", "minecraft");
  return path.join(os.homedir(), ".minecraft");
}

async function fetchWithRetry(url: string, retries = 3): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      const response = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
      if (!response.ok) throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      return response;
    } catch (error) {
      lastError = error;
      if (attempt < retries) await new Promise(r => setTimeout(r, 1000 * attempt));
    }
  }
  throw lastError;
}

async function apiJson(url: string) {
  const response = await fetchWithRetry(url);
  return response.json();
}

function platformName() {
  return process.platform === "win32" ? "windows" : process.platform === "darwin" ? "osx" : "linux";
}

function libraryAllowed(library: any) {
  if (!Array.isArray(library.rules) || !library.rules.length) return true;
  let allowed = false;
  for (const rule of library.rules) {
    const osRule = rule.os;
    const matches = !osRule || (!osRule.name || osRule.name === platformName());
    if (matches) allowed = rule.action === "allow";
  }
  return allowed;
}

async function downloadTo(url: string, destination: string) {
  const response = await fetchWithRetry(url);
  const bytes = Buffer.from(await response.arrayBuffer());
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.writeFile(destination, bytes);
}

async function runPool<T>(items: T[], concurrency: number, task: (item: T) => Promise<void>) {
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const item = items[cursor++];
      await task(item);
    }
  }));
}

function safeName(value: string) {
  return value.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").replace(/\s+/g, " ").trim().slice(0, 80) || "Minecraft profile";
}

async function downloadFile(url: string, destination: string, sha1?: string, sha512?: string) {
  const response = await fetchWithRetry(url);
  const data = Buffer.from(await response.arrayBuffer());
  if (sha1 && createHash("sha1").update(data).digest("hex") !== sha1.toLowerCase()) throw new Error("SHA-1 файла не совпадает; файл отклонён");
  if (sha512 && createHash("sha512").update(data).digest("hex") !== sha512.toLowerCase()) throw new Error("SHA-512 файла не совпадает; файл отклонён");
  await fs.mkdir(path.dirname(destination), { recursive: true });
  await fs.writeFile(destination, data);
}

async function unzipSafe(archive: Buffer, targetDir: string) {
  let offset = archive.length - 22;
  while (offset >= 0 && archive.readUInt32LE(offset) !== 0x06054b50) offset--;
  if (offset < 0) throw new Error("Некорректный ZIP-архив");
  const totalEntries = archive.readUInt16LE(offset + 10);
  let cdOffset = archive.readUInt32LE(offset + 16);

  for (let i = 0; i < totalEntries; i++) {
    if (archive.readUInt32LE(cdOffset) !== 0x02014b50) break;
    const compression = archive.readUInt16LE(cdOffset + 10);
    const compressedSize = archive.readUInt32LE(cdOffset + 20);
    const nameLen = archive.readUInt16LE(cdOffset + 28);
    const extraLen = archive.readUInt16LE(cdOffset + 30);
    const commentLen = archive.readUInt16LE(cdOffset + 32);
    const localHeaderOffset = archive.readUInt32LE(cdOffset + 42);
    const entryName = archive.subarray(cdOffset + 46, cdOffset + 46 + nameLen).toString("utf8");
    cdOffset += 46 + nameLen + extraLen + commentLen;

    const normalized = entryName.replace(/\\/g, "/");
    if (!normalized || normalized.startsWith("/") || normalized.split("/").some(p => p === "..")) continue;
    const dest = path.join(targetDir, ...normalized.split("/"));
    if (normalized.endsWith("/")) {
      await fs.mkdir(dest, { recursive: true });
      continue;
    }

    const localNameLen = archive.readUInt16LE(localHeaderOffset + 26);
    const localExtraLen = archive.readUInt16LE(localHeaderOffset + 28);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const rawData = archive.subarray(dataStart, dataStart + compressedSize);
    const content = compression === 0 ? rawData : compression === 8 ? inflateRawSync(rawData) : null;
    if (!content) continue;
    await fs.mkdir(path.dirname(dest), { recursive: true });
    await fs.writeFile(dest, content);
  }
}

async function installVanillaVersion(id: string, root: string) {
  const manifest: any = await apiJson(MOJANG_MANIFEST);
  const entry = (manifest.versions || []).find((v: any) => v.id === id);
  if (!entry?.url) throw new Error(`Версия ${id} отсутствует в официальном манифесте Mojang`);
  const metadata: any = await apiJson(entry.url);
  const versionDir = path.join(root, "versions", id);
  await fs.mkdir(versionDir, { recursive: true });
  await fs.writeFile(path.join(versionDir, `${id}.json`), JSON.stringify(metadata, null, 2));
  const client = metadata.downloads?.client;
  if (!client?.url) throw new Error("Для этой версии Mojang не опубликовал клиентский JAR");
  await downloadFile(client.url, path.join(versionDir, `${id}.jar`), client.sha1);

  const libraries = (metadata.libraries || []).filter(libraryAllowed);
  const artifacts: Array<{ url: string; path: string; sha1?: string }> = [];
  const natives: Array<{ url: string; path: string }> = [];
  for (const library of libraries) {
    const artifact = library.downloads?.artifact;
    if (artifact?.url && artifact?.path) {
      artifacts.push({ url: artifact.url, path: path.join(root, "libraries", ...artifact.path.split("/")), sha1: artifact.sha1 });
    } else if (typeof library.name === "string") {
      const [coordinate, extension = "jar"] = library.name.split("@");
      const parts = coordinate.split(":");
      if (parts.length >= 3) {
        const [group, artifactName, version, classifier] = parts;
        const fileName = `${artifactName}-${version}${classifier ? `-${classifier}` : ""}.${extension}`;
        const relative = `${group.replace(/\./g, "/")}/${artifactName}/${version}/${fileName}`;
        const baseUrl = typeof library.url === "string" ? library.url : "https://libraries.minecraft.net/";
        artifacts.push({ url: new URL(relative, baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`).toString(), path: path.join(root, "libraries", ...relative.split("/")) });
      }
    }
    const nativeKey = library.natives?.[platformName()];
    const nativeClassifier = nativeKey?.replace("${arch}", process.arch === "ia32" ? "32" : "64");
    const nativeArtifact = nativeClassifier ? library.downloads?.classifiers?.[nativeClassifier] : null;
    if (nativeArtifact?.url && nativeArtifact?.path) {
      natives.push({ url: nativeArtifact.url, path: path.join(root, "libraries", ...nativeArtifact.path.split("/")) });
    }
  }

  await runPool(artifacts, 4, async file => {
    try { await fs.access(file.path); } catch { await downloadFile(file.url, file.path, file.sha1); }
  });

  const nativeDir = path.join(versionDir, "natives");
  await fs.mkdir(nativeDir, { recursive: true });
  await runPool(natives, 4, async file => {
    try { await fs.access(file.path); } catch { await downloadTo(file.url, file.path); }
    const archive = await fs.readFile(file.path);
    await unzipSafe(archive, nativeDir);
  });

  const assetIndex = metadata.assetIndex;
  if (assetIndex?.url && assetIndex?.id) {
    const indexPath = path.join(root, "assets", "indexes", `${assetIndex.id}.json`);
    await downloadTo(assetIndex.url, indexPath);
    const index: any = JSON.parse(await fs.readFile(indexPath, "utf8"));
    const objects = Object.values(index.objects || {}) as Array<{ hash: string; size?: number }>;
    await runPool(objects, 4, async object => {
      if (!object.hash) return;
      const objectPath = path.join(root, "assets", "objects", object.hash.slice(0, 2), object.hash);
      try { await fs.access(objectPath); } catch { await downloadTo(`https://resources.download.minecraft.net/${object.hash}`, objectPath); }
    });
  }

  return { entry, versionDir, librariesCount: artifacts.length, assetId: assetIndex?.id || "не требуются" };
}


async function ensureFabricLoader(mcVersion: string, fabricLoader: string, root: string) {
  let v = fabricLoader;
  if (!v || v === "latest") {
    const list = await apiJson(`https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(mcVersion)}`) as any[];
    v = (list.find(l => l.loader?.stable) || list[0])?.loader?.version;
    if (!v) throw new Error("Fabric не найден");
  }
  const id = `fabric-loader-${v}-${mcVersion}`;
  const jp = path.join(root, "versions", id, `${id}.json`);
  let m: any;
  try { m = JSON.parse(await fs.readFile(jp, "utf8")); } catch {
    m = await apiJson(`https://meta.fabricmc.net/v2/versions/loader/${encodeURIComponent(mcVersion)}/${encodeURIComponent(v)}/profile/json`);
    await fs.mkdir(path.dirname(jp), { recursive: true });
    await fs.writeFile(jp, JSON.stringify(m, null, 2));
  }
  for (const lib of m.libraries || []) {
    const [g, a, ver] = String(lib.name || "").split(":");
    if (!g || !a || !ver) continue;
    const rel = `${g.replace(/\./g, "/")}/${a}/${ver}/${a}-${ver}.jar`;
    const dest = path.join(root, "libraries", ...rel.split("/"));
    const base = lib.url || "https://maven.fabricmc.net/";
    try { await fs.access(dest); } catch { await downloadTo(new URL(rel, base.endsWith("/") ? base : `${base}/`).toString(), dest); }
  }
  return { loaderMeta: m, loaderVersion: v };
}

function launchClientProcess(params: {
  mcVersion: string;
  username: string;
  assetsRoot: string;
  gameDirectory: string;
  vanillaMeta: any;
  loaderMeta?: any;
  ramMb?: number;
}) {
  const { mcVersion, username, assetsRoot, gameDirectory, vanillaMeta, loaderMeta, ramMb } = params;
  const hash = createHash("md5").update(`OfflinePlayer:${username}`, "utf8").digest();
  hash[6] = (hash[6] & 0x0f) | 0x30;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const offlineUuid = hash.toString("hex");

  const sep = process.platform === "win32" ? ";" : ":";
  const cpEntries: string[] = [];
  const getLibKey = (lib: any) => {
    const parts = String(lib.name || "").split("@")[0].split(":");
    return parts.length >= 4 ? `${parts[0]}:${parts[1]}:${parts[3]}` : `${parts[0]}:${parts[1]}`;
  };
  const libMap = new Map<string, any>();
  for (const lib of (vanillaMeta.libraries || []).filter(libraryAllowed)) {
    libMap.set(getLibKey(lib), lib);
  }
  for (const lib of (loaderMeta?.libraries || [])) {
    libMap.set(getLibKey(lib), lib);
  }
  const allLibs = Array.from(libMap.values());

  for (const library of allLibs) {
    const artifact = library.downloads?.artifact;
    if (artifact?.path) {
      cpEntries.push(path.join(assetsRoot, "libraries", ...artifact.path.split("/")));
    } else if (typeof library.name === "string") {
      const [coordinate, extension = "jar"] = library.name.split("@");
      const [group, artifactName, version, classifier] = coordinate.split(":");
      if (group && artifactName && version) {
        const fileName = `${artifactName}-${version}${classifier ? `-${classifier}` : ""}.${extension}`;
        cpEntries.push(path.join(assetsRoot, "libraries", ...group.split("."), artifactName, version, fileName));
      }
    }
  }
  cpEntries.push(path.join(assetsRoot, "versions", mcVersion, `${mcVersion}.jar`));

  const nativesDir = path.join(assetsRoot, "versions", mcVersion, "natives");
  const assetsDir = path.join(assetsRoot, "assets");
  const ram = Math.max(1024, Number(ramMb) || 3072);

  const vars: Record<string, string> = {
    "${auth_player_name}": username,
    "${version_name}": loaderMeta?.id || mcVersion,
    "${game_directory}": gameDirectory,
    "${assets_root}": assetsDir,
    "${game_assets}": assetsDir,
    "${assets_index_name}": vanillaMeta.assetIndex?.id || "legacy",
    "${auth_uuid}": offlineUuid,
    "${auth_access_token}": "0",
    "${clientid}": offlineUuid,
    "${auth_xuid}": "0",
    "${user_type}": "legacy",
    "${version_type}": vanillaMeta.type || "release",
    "${user_properties}": "{}",
    "${natives_directory}": nativesDir,
    "${launcher_name}": "DrainLauncher",
    "${launcher_version}": "0.3.4",
    "${classpath}": cpEntries.join(sep)
  };

  const replaceVars = (str: string) =>
    Object.entries(vars).reduce((acc, [key, val]) => acc.split(key).join(val), str);

  const clientJar = path.join(assetsRoot, "versions", mcVersion, `${mcVersion}.jar`);
  const jvmArgs: string[] = [`-Xmx${ram}M`, `-Xms1024M`, `-Dfabric.gameJarPath=${clientJar}`];
  const gameArgs: string[] = [];
  const rawJvm = [...(vanillaMeta.arguments?.jvm || []), ...(loaderMeta?.arguments?.jvm || [])];
  const rawGame = [...(vanillaMeta.arguments?.game || []), ...(loaderMeta?.arguments?.game || [])];

  if (rawJvm.length || rawGame.length) {
    for (const arg of rawJvm) if (typeof arg === "string") jvmArgs.push(replaceVars(arg));
    for (const arg of rawGame) if (typeof arg === "string") gameArgs.push(replaceVars(arg));
  } else {
    jvmArgs.push(`-Djava.library.path=${nativesDir}`, "-cp", cpEntries.join(sep));
    if (typeof vanillaMeta.minecraftArguments === "string") {
      gameArgs.push(...vanillaMeta.minecraftArguments.split(" ").map(replaceVars));
    }
  }

  const mainClass = loaderMeta?.mainClass || vanillaMeta.mainClass || "net.minecraft.client.main.Main";
  console.log("[DRAIN LAUNCH]:", mainClass, "in", gameDirectory);
  const child = spawn("java", [...jvmArgs, mainClass, ...gameArgs], { cwd: gameDirectory });
  child.stdout?.on("data", d => process.stdout.write("[MC]: " + d));
  child.stderr?.on("data", d => process.stderr.write("[MC ERR]: " + d));
  child.on("error", err => console.error("[SPAWN ERR]:", err));
  return { ok: true, pid: child.pid, uuid: offlineUuid };
}


ipcMain.handle("game:installed", async (_event, input?: { gameDirectory?: string }) => {
  const root = typeof input?.gameDirectory === "string" && path.isAbsolute(input.gameDirectory) ? path.resolve(input.gameDirectory) : gameDir();
  const vDir = path.join(root, "versions");
  try {
    const entries = await fs.readdir(vDir, { withFileTypes: true });
    const installed: string[] = [];
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      try {
        await fs.access(path.join(vDir, e.name, `${e.name}.json`));
        await fs.access(path.join(vDir, e.name, `${e.name}.jar`));
        installed.push(e.name);
      } catch {}
    }
    return installed;
  } catch { return []; }
});

ipcMain.handle("game:versions", async () => {
  const manifest: any = await apiJson(MOJANG_MANIFEST);
  return { latest: manifest.latest, versions: (manifest.versions || []).map((v: any) => ({ id: v.id, type: v.type, releaseTime: v.releaseTime, url: v.url })) };
});

ipcMain.handle("game:install-version", async (_event, input: { id: string; gameDirectory?: string }) => {
  const id = String(input?.id || "").slice(0, 80);
  if (!/^[A-Za-z0-9._-]{1,80}$/.test(id)) throw new Error("Некорректный идентификатор версии");
  const root = typeof input.gameDirectory === "string" && path.isAbsolute(input.gameDirectory) ? path.resolve(input.gameDirectory) : gameDir();
  const res = await installVanillaVersion(id, root);
  return { ok: true, id, type: res.entry.type, path: res.versionDir, libraries: res.librariesCount, assets: res.assetId, note: "Клиент, библиотеки и ресурсы версии загружены." };
});

ipcMain.handle("game:play", async (_event, input: { id: string; username: string; gameDirectory?: string; ramMb?: number }) => {
  const id = String(input?.id || "").trim();
  const username = String(input?.username || "").trim();
  if (!id) throw new Error("Сначала выбери версию Minecraft.");
  if (!/^[a-zA-Z0-9_]{3,16}$/.test(username)) throw new Error("Создай или выбери профиль с ником от 3 до 16 символов (латиница, цифры или _).");
  const root = typeof input?.gameDirectory === "string" && path.isAbsolute(input.gameDirectory) ? path.resolve(input.gameDirectory) : gameDir();
  const jsonPath = path.join(root, "versions", id, `${id}.json`);
  let vanillaMeta: any;
  try { vanillaMeta = JSON.parse(await fs.readFile(jsonPath, "utf8")); } catch { throw new Error(`Версия ${id} ещё не установлена. Нажми «Установить Minecraft».`); }
  return launchClientProcess({ mcVersion: id, username, assetsRoot: root, gameDirectory: root, vanillaMeta, ramMb: input?.ramMb });
});

ipcMain.handle("modrinth:search", async (_event, input: { query: string; type: ProjectType; limit?: number }) => {
  const type = ["mod", "modpack", "resourcepack", "shader"].includes(input?.type) ? input.type : "mod";
  const query = typeof input?.query === "string" ? input.query.slice(0, 100) : "";
  const facets = encodeURIComponent(JSON.stringify([[`project_type:${type}`]]));
  const url = `${API}/search?query=${encodeURIComponent(query)}&facets=${facets}&limit=${Math.min(Math.max(input?.limit || 20, 1), 30)}&index=${type === "modpack" ? "downloads" : "relevance"}`;
  return apiJson(url);
});

ipcMain.handle("modrinth:install", async (_event, input: { projectId: string; type: ProjectType; gameDirectory?: string; targetInstanceDir?: string; gameVersion?: string; loader?: string }) => {
  const projectId = String(input?.projectId || "").slice(0, 64);
  const type = input?.type;
  if (!/^[\w-]{3,64}$/.test(projectId) || !["mod", "modpack", "resourcepack", "shader"].includes(type)) throw new Error("Некорректный проект");
  const project: any = await apiJson(`${API}/project/${encodeURIComponent(projectId)}`);
  const qp = new URLSearchParams();
  if (input?.gameVersion) qp.set("game_versions", JSON.stringify([input.gameVersion]));
  if (input?.loader && type === "mod") qp.set("loaders", JSON.stringify([input.loader]));
  const qStr = qp.toString();
  let versions = await apiJson(`${API}/project/${encodeURIComponent(projectId)}/version${qStr ? `?${qStr}` : ""}`) as any[];
  if (!versions.length && qStr) versions = await apiJson(`${API}/project/${encodeURIComponent(projectId)}/version`) as any[];
  if (!versions.length) throw new Error("У проекта нет опубликованных версий");
  const version = versions.find((v: any) => (!input?.gameVersion || v.game_versions?.includes(input.gameVersion)) && (!input?.loader || type !== "mod" || v.loaders?.includes(input.loader))) || versions[0];
  const primary = version.files?.find((f: any) => f.primary) || version.files?.[0];
  if (!primary?.url) throw new Error("У версии нет файла для скачивания");

  if (type === "modpack") {
    if (!String(primary.filename).toLowerCase().endsWith(".mrpack")) throw new Error("Первая версия проекта не содержит .mrpack");
    const root = path.join(app.getPath("userData"), "profiles", safeName(project.title));
    try { await fs.access(root); throw new Error("Сборка с таким названием уже установлена."); } catch (e: any) { if (e?.code !== "ENOENT") throw e; }
    const temp = path.join(app.getPath("temp"), `drain-${projectId}-${Date.now()}.mrpack`);
    try {
      await downloadFile(primary.url, temp, primary.hashes?.sha1, primary.hashes?.sha512);
      const archive = await fs.readFile(temp);
      await fs.mkdir(root, { recursive: true });
      await unzipSafe(archive, root);
      const manifest = JSON.parse(await fs.readFile(path.join(root, "modrinth.index.json"), "utf8"));
      if (manifest.game !== "minecraft" || !Array.isArray(manifest.files)) throw new Error("Некорректный manifest сборки");
      for (const file of manifest.files) {
        if (file.env?.client === "unsupported") continue;
        const rel = String(file.path || "").replace(/\\/g, "/");
        if (!rel || rel.startsWith("/") || rel.split("/").some(p => p === "..")) throw new Error("Небезопасный путь");
        await downloadFile(file.downloads[0], path.join(root, "instance", rel), file.hashes?.sha1, file.hashes?.sha512);
      }
      for (const folder of ["overrides", "client-overrides"]) {
        try { await fs.cp(path.join(root, folder), path.join(root, "instance"), { recursive: true, force: true }); } catch (e: any) { if (e?.code !== "ENOENT") throw e; }
      }
      const profile = { name: project.title, projectId, versionId: version.id, gameVersion: manifest.dependencies?.minecraft || "unknown", loaders: manifest.dependencies || {}, instancePath: path.join(root, "instance"), installedAt: new Date().toISOString(), status: "ready" };
      await fs.writeFile(path.join(root, "drain-profile.json"), JSON.stringify(profile, null, 2));
      return { ok: true, name: project.title, kind: "modpack", gameVersion: profile.gameVersion, loaders: profile.loaders, path: root, note: "Сборка импортирована! Открой «Мои сборки»." };
    } catch (error) { await fs.rm(root, { recursive: true, force: true }); throw error; }
    finally { await fs.rm(temp, { force: true }); }
  }

  const targetFolder = type === "mod" ? "mods" : type === "shader" ? "shaderpacks" : "resourcepacks";
  const selectedGameDir = typeof input.targetInstanceDir === "string" && path.isAbsolute(input.targetInstanceDir) ? path.resolve(input.targetInstanceDir) : (typeof input.gameDirectory === "string" && path.isAbsolute(input.gameDirectory) ? path.resolve(input.gameDirectory) : gameDir());
  const destination = path.join(selectedGameDir, targetFolder, safeName(primary.filename));
  await downloadFile(primary.url, destination, primary.hashes?.sha1, primary.hashes?.sha512);
  return { ok: true, name: project.title, kind: type, path: destination, note: "Файл скачан в папку Minecraft." };
});

ipcMain.handle("modpacks:list", async () => {
  const profilesDir = path.join(app.getPath("userData"), "profiles");
  try {
    const entries = await fs.readdir(profilesDir, { withFileTypes: true });
    const list = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const profileDir = path.join(profilesDir, entry.name);
      try {
        const raw = await fs.readFile(path.join(profileDir, "drain-profile.json"), "utf8");
        list.push({ ...JSON.parse(raw), profileDir });
      } catch {}
    }
    return list;
  } catch { return []; }
});

ipcMain.handle("modpacks:play", async (_event, input: { profileDir: string; username: string; gameDirectory?: string; ramMb?: number }) => {
  const username = String(input?.username || "").trim();
  if (!/^[a-zA-Z0-9_]{3,16}$/.test(username)) throw new Error("Создай или выбери профиль с ником от 3 до 16 символов (латиница, цифры или _).");
  const profileDir = path.resolve(input.profileDir);
  const profile = JSON.parse(await fs.readFile(path.join(profileDir, "drain-profile.json"), "utf8"));
  const mcVersion: string = profile.gameVersion;
  const fabricLoader: string | undefined = profile.loaders?.["fabric-loader"];
  const root = typeof input?.gameDirectory === "string" && path.isAbsolute(input.gameDirectory) ? path.resolve(input.gameDirectory) : gameDir();

  const vanillaJsonPath = path.join(root, "versions", mcVersion, `${mcVersion}.json`);
  try { await fs.access(vanillaJsonPath); } catch { await installVanillaVersion(mcVersion, root); }
  const vanillaMeta = JSON.parse(await fs.readFile(vanillaJsonPath, "utf8"));
  let loaderMeta: any = null;

  if (fabricLoader) {
    const fabricId = `fabric-loader-${fabricLoader}-${mcVersion}`;
    const fabricJsonPath = path.join(root, "versions", fabricId, `${fabricId}.json`);
    try { loaderMeta = JSON.parse(await fs.readFile(fabricJsonPath, "utf8")); }
    catch {
      const fabricUrl = "https://meta.fabricmc.net" + `/v2/versions/loader/${encodeURIComponent(mcVersion)}/${encodeURIComponent(fabricLoader)}/profile/json`;
      loaderMeta = await apiJson(fabricUrl);
      await fs.mkdir(path.dirname(fabricJsonPath), { recursive: true });
      await fs.writeFile(fabricJsonPath, JSON.stringify(loaderMeta, null, 2));
    }
    for (const lib of loaderMeta.libraries || []) {
      const [group, artifactName, version] = String(lib.name || "").split(":");
      if (!group || !artifactName || !version) continue;
      const rel = `${group.replace(/\./g, "/")}/${artifactName}/${version}/${artifactName}-${version}.jar`;
      const dest = path.join(root, "libraries", ...rel.split("/"));
      const base = lib.url || "https://maven.fabricmc.net/";
      try { await fs.access(dest); } catch { await downloadTo(new URL(rel, base.endsWith("/") ? base : `${base}/`).toString(), dest); }
    }
  }

  return launchClientProcess({ mcVersion, username, assetsRoot: root, gameDirectory: profile.instancePath, vanillaMeta, loaderMeta, ramMb: input?.ramMb });
});


ipcMain.handle("modpacks:create", async (_event, input: { name: string; gameVersion: string; loader: "vanilla" | "fabric"; gameDirectory?: string }) => {
  const cleanName = safeName(String(input?.name || ""));
  const mcVersion = String(input?.gameVersion || "").trim();
  if (!cleanName || !mcVersion) throw new Error("Укажи название сборки и версию Minecraft.");
  const folderSlug = cleanName.replace(/[^a-zA-Z0-9_-]/g, "_").replace(/_+/g, "_").replace(/^_|_$/g, "") || `pack-${Date.now()}`;
  const root = path.join(app.getPath("userData"), "profiles", folderSlug);
  try { await fs.access(root); throw new Error("Сборка с таким названием уже существует."); } catch (e: any) { if (e?.code !== "ENOENT") throw e; }

  const assetsRoot = typeof input?.gameDirectory === "string" && path.isAbsolute(input.gameDirectory) ? path.resolve(input.gameDirectory) : gameDir();
  try { await fs.access(path.join(assetsRoot, "versions", mcVersion, `${mcVersion}.json`)); }
  catch { await installVanillaVersion(mcVersion, assetsRoot); }

  const loaders: Record<string, string> = { minecraft: mcVersion };
  if (input?.loader === "fabric") {
    const { loaderVersion } = await ensureFabricLoader(mcVersion, "latest", assetsRoot);
    loaders["fabric-loader"] = loaderVersion;
  }

  const instancePath = path.join(root, "instance");
  await fs.mkdir(path.join(instancePath, "mods"), { recursive: true });
  await fs.mkdir(path.join(instancePath, "resourcepacks"), { recursive: true });
  await fs.mkdir(path.join(instancePath, "shaderpacks"), { recursive: true });

  const profile = { name: cleanName, gameVersion: mcVersion, loaders, instancePath, installedAt: new Date().toISOString(), status: "ready" };
  await fs.writeFile(path.join(root, "drain-profile.json"), JSON.stringify(profile, null, 2));
  return { ...profile, profileDir: root };
});

ipcMain.handle("modpacks:files", async (_event, input: { instancePath: string }) => {
  const inst = path.resolve(input.instancePath);
  const readDirFiles = async (sub: string) => {
    try {
      const items = await fs.readdir(path.join(inst, sub), { withFileTypes: true });
      return items.filter(i => i.isFile()).map(i => i.name);
    } catch { return []; }
  };
  return { mods: await readDirFiles("mods"), resourcepacks: await readDirFiles("resourcepacks"), shaderpacks: await readDirFiles("shaderpacks") };
});

ipcMain.handle("modpacks:remove-file", async (_event, input: { instancePath: string; folder: "mods" | "resourcepacks" | "shaderpacks"; fileName: string }) => {
  if (!["mods", "resourcepacks", "shaderpacks"].includes(input.folder)) throw new Error("Неверная папка");
  await fs.rm(path.join(path.resolve(input.instancePath), input.folder, path.basename(input.fileName)), { force: true });
  return { ok: true };
});

ipcMain.handle("modpacks:delete", async (_event, input: { profileDir: string }) => {
  const profilesRoot = path.join(app.getPath("userData"), "profiles");
  const target = path.resolve(input.profileDir);
  if (!target.startsWith(profilesRoot + path.sep)) throw new Error("Некорректный путь сборки");
  await fs.rm(target, { recursive: true, force: true });
  return { ok: true };
});

ipcMain.handle("modpacks:open-folder", async (_event, input: { instancePath: string }) => {
  await shell.openPath(path.resolve(input.instancePath));
});

ipcMain.handle("game:choose-folder", async () => {
  const result = await dialog.showOpenDialog({ properties: ["openDirectory", "createDirectory"] });
  return result.canceled ? null : result.filePaths[0];
});

function createWindow() {
  const win = new BrowserWindow({ width: 1440, height: 900, minWidth: 1050, minHeight: 680, backgroundColor: "#17191d", title: "DrainLauncher", icon: path.join(__dirname, "../build/icon.png"), frame: false, autoHideMenuBar: true, titleBarStyle: "hidden", webPreferences: { preload: path.join(__dirname, "preload.js"), contextIsolation: true, nodeIntegration: false, sandbox: true } });
  win.setMenuBarVisibility(false);
  if (process.env.VITE_DEV_SERVER_URL) void win.loadURL(process.env.VITE_DEV_SERVER_URL);
  else void win.loadFile(path.join(__dirname, "../dist/index.html"));
}

ipcMain.on("window:minimize", event => BrowserWindow.fromWebContents(event.sender)?.minimize());
ipcMain.on("window:toggle-maximize", event => { const win = BrowserWindow.fromWebContents(event.sender); if (win) win.isMaximized() ? win.unmaximize() : win.maximize(); });
ipcMain.on("window:close", event => BrowserWindow.fromWebContents(event.sender)?.close());
app.whenReady().then(() => { Menu.setApplicationMenu(null); createWindow(); app.on("activate", () => { if (!BrowserWindow.getAllWindows().length) createWindow(); }); });
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
