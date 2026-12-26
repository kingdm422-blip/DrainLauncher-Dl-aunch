import { useEffect, useState } from "react";
import {
  Blocks, Compass, FolderOpen, Gamepad2, HardDrive,
  Layers3, Palette, RefreshCw, Settings, ShieldCheck, Sparkles, UserRound, Search, SlidersHorizontal, RotateCcw,
  Minus, Square, X, Download, Play, ChevronDown, Loader2
} from "lucide-react";

type Section = "home" | "discover" | "library" | "mods" | "packs" | "shaders" | "updates" | "settings" | "personalize";
const nav: { id: Section; label: string; icon: typeof Gamepad2 }[] = [
  { id: "home", label: "Главная", icon: Gamepad2 },
  { id: "discover", label: "Каталог", icon: Compass },
  { id: "library", label: "Мои сборки", icon: Layers3 },
  { id: "mods", label: "Моды", icon: Blocks },
  { id: "packs", label: "Ресурспаки", icon: Palette },
  { id: "shaders", label: "Шейдеры", icon: Sparkles },
  { id: "updates", label: "Обновления", icon: RefreshCw },
  { id: "settings", label: "Настройки", icon: Settings },
  { id: "personalize", label: "Персонализация", icon: SlidersHorizontal }
];

function App() {
  const [section, setSection] = useState<Section>("home");
  const [query, setQuery] = useState("");
  const [checking, setChecking] = useState(false);
  const [projects, setProjects] = useState<ModrinthProject[]>([]);
  const [searching, setSearching] = useState(false);
  const [installing, setInstalling] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  type GameVersion = { id: string; type: string; releaseTime: string; url: string };
  const [gameVersions, setGameVersions] = useState<GameVersion[]>([]);
  const [versionFilter, setVersionFilter] = useState("release");
  const [selectedVersion, setSelectedVersion] = useState("");
  const [versionLoading, setVersionLoading] = useState(false);
  const [versionInstalling, setVersionInstalling] = useState(false);
  const [installedVersion, setInstalledVersion] = useState("");
  const [installedVersionsList, setInstalledVersionsList] = useState<string[]>([]);
  const [verMenuOpen, setVerMenuOpen] = useState(false);
  const [verSearch, setVerSearch] = useState("");
  const refreshInstalledVersions = () => {
    window.drain?.game?.installed?.(gameFolder || undefined).then((list: string[]) => setInstalledVersionsList(list || [])).catch(() => {});
  };
  const [gameFolder, setGameFolder] = useState(() => localStorage.getItem("drainlauncher-game-folder") || "");
  useEffect(() => { refreshInstalledVersions(); }, [gameFolder, installedVersion]);
  type LocalProfile = { id: string; name: string };
  const [profiles, setProfiles] = useState<LocalProfile[]>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("drainlauncher-profiles") || "[]") as LocalProfile[];
      if (saved.length) return saved;
      const legacy = localStorage.getItem("drainlauncher-offline-name");
      return legacy ? [{ id: `legacy-${legacy}`, name: legacy }] : [];
    } catch { return []; }
  });
  const [activeProfileId, setActiveProfileId] = useState(() => localStorage.getItem("drainlauncher-active-profile") || "");
  const offlineName = profiles.find(profile => profile.id === activeProfileId)?.name || profiles[0]?.name || "";
  const [accountOpen, setAccountOpen] = useState(false);
  const [nicknameDraft, setNicknameDraft] = useState("");
  const [accountError, setAccountError] = useState("");
  const projectType = section === "discover" ? "modpack" : section === "packs" ? "resourcepack" : section === "shaders" ? "shader" : "mod";
  const defaults = { theme: "forest", accent: "#91a982", background: "#17191d", surface: "#14151c", panel: "#1c1d27", text: "#f4f3fa", muted: "#9293a3", border: "#343640", hero: "#24203a", logo: "#91a982", sidebar: "left", sidebarWidth: 252, compact: false, scale: 100, radius: 12, animations: true, showProfile: true, showStorage: true, showSnapshots: false, showBetaAlpha: false };
  const [prefs, setPrefs] = useState(() => {
    try { return { ...defaults, ...JSON.parse(localStorage.getItem("drainlauncher-appearance") || "{}") }; }
    catch { return defaults; }
  });
  useEffect(() => { localStorage.setItem("drainlauncher-appearance", JSON.stringify(prefs)); }, [prefs]);
  useEffect(() => { localStorage.setItem("drainlauncher-game-folder", gameFolder); }, [gameFolder]);
  useEffect(() => {
    if (!window.drain) return;
    let alive = true;
    setVersionLoading(true);
    window.drain.game.versions().then(result => {
      if (!alive) return;
      setGameVersions(result.versions || []);
      setSelectedVersion("");
    }).catch(error => { if (alive) setNotice(error instanceof Error ? error.message : "Не удалось получить список версий Minecraft"); })
      .finally(() => { if (alive) setVersionLoading(false); });
    return () => { alive = false; };
  }, []);
  const baseFilteredVersions = versionFilter === "installed"
    ? installedVersionsList.map(id => gameVersions.find(v => v.id === id) || { id, type: "installed", releaseTime: "", url: "" })
    : gameVersions.filter(version => version.type === versionFilter);
  const visibleVersions = baseFilteredVersions.filter(v => v.id.toLowerCase().includes(verSearch.trim().toLowerCase()));
  const installGameVersion = async () => {
    if (!selectedVersion || !window.drain) return;
    setVersionInstalling(true); setNotice("");
    try {
      const result = await window.drain.game.installVersion(selectedVersion, gameFolder || undefined);
      setInstalledVersion(result.id);
      setNotice(`${result.id}: ${result.note} Папка: ${result.path}`);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Не удалось установить версию"); }
    finally { setVersionInstalling(false); }
  };
  const [installedModpacks, setInstalledModpacks] = useState<ModpackProfile[]>([]);
  const [selectedPackDir, setSelectedPackDir] = useState("");
  const [launchingPack, setLaunchingPack] = useState<string | null>(null);
  const [creatingPack, setCreatingPack] = useState(false);
  const [newPackName, setNewPackName] = useState("");
  const [newPackVersion, setNewPackVersion] = useState("1.21.4");
  const [newPackLoader, setNewPackLoader] = useState<"fabric" | "vanilla">("fabric");
  const [managedPack, setManagedPack] = useState<ModpackProfile | null>(null);
  const [packFiles, setPackFiles] = useState<{ mods: string[]; resourcepacks: string[]; shaderpacks: string[] }>({ mods: [], resourcepacks: [], shaderpacks: [] });

  const reloadModpacks = async () => {
    if (!window.drain?.modpacks) return;
    const list = await window.drain.modpacks.list().catch(() => []);
    setInstalledModpacks(list);
    if (list.length && !list.some(p => p.profileDir === selectedPackDir)) setSelectedPackDir(list[0].profileDir);
  };
  useEffect(() => { if (["library", "mods", "packs", "shaders"].includes(section)) void reloadModpacks(); }, [section]);

  const openPackManager = async (pack: ModpackProfile) => {
    setManagedPack(pack);
    if (window.drain?.modpacks) setPackFiles(await window.drain.modpacks.files(pack.instancePath));
  };
  const createCustomPack = async () => {
    if (!window.drain?.modpacks || !newPackName.trim()) { setNotice("Введи название новой сборки."); return; }
    setCreatingPack(true);
    setNotice(`Создаём сборку «${newPackName.trim()}» и качаем Minecraft ${newPackVersion}...`);
    try {
      const created = await window.drain.modpacks.create({ name: newPackName.trim(), gameVersion: newPackVersion, loader: newPackLoader, gameDirectory: gameFolder || undefined });
      setNewPackName("");
      await reloadModpacks();
      setSelectedPackDir(created.profileDir);
      setNotice(`Сборка «${created.name}» создана!`);
    } catch (err) { setNotice(err instanceof Error ? err.message : "Ошибка создания"); }
    finally { setCreatingPack(false); }
  };
  const removeFileFromPack = async (folder: "mods" | "resourcepacks" | "shaderpacks", fileName: string) => {
    if (!managedPack || !window.drain?.modpacks) return;
    await window.drain.modpacks.removeFile(managedPack.instancePath, folder, fileName);
    setPackFiles(await window.drain.modpacks.files(managedPack.instancePath));
    setNotice(`Удалено: ${fileName}`);
  };
  const deleteModpack = async (pack: ModpackProfile) => {
    if (!window.drain?.modpacks) return;
    await window.drain.modpacks.delete(pack.profileDir);
    if (managedPack?.profileDir === pack.profileDir) setManagedPack(null);
    await reloadModpacks();
    setNotice(`Сборка «${pack.name}» удалена.`);
  };
  const playModpack = async (profileDir: string, name: string) => {
    if (!offlineName) { setAccountOpen(true); setNotice("Сначала введи никнейм для оффлайн-игры."); return; }
    setLaunchingPack(profileDir);
    setNotice(`Запускаем сборку «${name}»...`);
    try {
      await window.drain?.modpacks.play({ profileDir, username: offlineName, gameDirectory: gameFolder || undefined });
      setNotice(`Сборка «${name}» запущена (${offlineName})!`);
    } catch (err) { setNotice(err instanceof Error ? err.message : "Ошибка запуска"); }
    finally { setLaunchingPack(null); }
  };
  const playGame = async () => {
    if (!selectedVersion) {
      setNotice("Сначала выбери версию Minecraft.");
      return;
    }
    if (!offlineName) {
      setAccountOpen(true);
      setNotice("Сначала введи никнейм для оффлайн-игры.");
      return;
    }
    setNotice(`Запускаем Minecraft ${selectedVersion} под ником ${offlineName}...`);
    try {
      await window.drain?.game.play({
        id: selectedVersion,
        username: offlineName,
        gameDirectory: gameFolder || undefined
      });
      setNotice(`Minecraft ${selectedVersion} запущен (${offlineName})!`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Не удалось запустить Minecraft");
    }
  };



  useEffect(() => { localStorage.setItem("drainlauncher-profiles", JSON.stringify(profiles)); }, [profiles]);
  useEffect(() => { if (!activeProfileId && profiles.length) setActiveProfileId(profiles[0].id); }, [activeProfileId, profiles]);
  useEffect(() => { if (activeProfileId) localStorage.setItem("drainlauncher-active-profile", activeProfileId); else localStorage.removeItem("drainlauncher-active-profile"); }, [activeProfileId]);
  const openAccounts = () => { setNicknameDraft(""); setAccountError(""); setAccountOpen(true); };
  const saveOfflineAccount = () => {
    const name = nicknameDraft.trim();
    if (!/^[A-Za-z0-9_]{3,16}$/.test(name)) {
      setAccountError("Ник должен содержать 3–16 символов: латинские буквы, цифры или _.");
      return;
    }
    const existing = profiles.find(profile => profile.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      setActiveProfileId(existing.id);
      setNotice(`Профиль «${existing.name}» уже есть — переключился на него.`);
    } else {
      const id = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const next = [...profiles, { id, name }];
      setProfiles(next);
      setActiveProfileId(id);
      setNotice(`Профиль «${name}» добавлен и выбран.`);
    }
    setAccountError(""); setNicknameDraft(""); setAccountOpen(false);
  };
  const removeOfflineAccount = (id: string) => {
    const next = profiles.filter(profile => profile.id !== id);
    setProfiles(next);
    if (activeProfileId === id) setActiveProfileId(next[0]?.id || "");
    setNotice("Профиль удалён с этого устройства.");
  };
  const updatePref = (key: keyof typeof defaults, value: string | number | boolean) => setPrefs((old: typeof defaults) => ({ ...old, [key]: value }));
  const themePresets = [
    { id: "forest", name: "Forest", accent: "#91a982", bg: "#17191d" },
    { id: "midnight", name: "Midnight", accent: "#7898dc", bg: "#151923" },
    { id: "ember", name: "Ember", accent: "#d18a69", bg: "#1c1918" },
    { id: "violet", name: "Violet", accent: "#a58bea", bg: "#17151e" },
    { id: "snow", name: "Snow", accent: "#71886b", bg: "#e9ece7" }
  ];
  const title = nav.find(item => item.id === section)?.label ?? "DrainLauncher";

  const checkUpdates = () => {
    setChecking(true);
    setNotice("Автоматическая проверка обновлений появится после подключения менеджера установленных версий.");
    window.setTimeout(() => setChecking(false), 900);
  };
  const searchProjects = async () => {
    if (!window.drain) { setNotice("Открой DrainLauncher как Electron-приложение, чтобы использовать каталог."); return; }
    setSearching(true); setNotice("");
    try { const result = await window.drain.modrinth.search(query, projectType); setProjects(result.hits || []); if (!result.hits?.length) setNotice("Ничего не найдено. Попробуй другой запрос."); }
    catch (error) { setNotice(error instanceof Error ? error.message : "Ошибка поиска Modrinth"); }
    finally { setSearching(false); }
  };
  useEffect(() => {
    if (!["discover", "mods", "packs", "shaders"].includes(section) || !window.drain) return;
    let active = true;
    setSearching(true);
    setNotice("");
    window.drain.modrinth.search("", projectType).then(result => {
      if (active) {
        setProjects(result.hits || []);
        if (!result.hits?.length) setNotice("Пока нет результатов. Попробуй поискать по названию.");
      }
    }).catch(error => {
      if (active) setNotice(error instanceof Error ? error.message : "Ошибка загрузки Modrinth");
    }).finally(() => { if (active) setSearching(false); });
    return () => { active = false; };
  }, [section, projectType]);

  const activeTargetPack = installedModpacks.find(p => p.profileDir === selectedPackDir);
  const installProject = async (project: ModrinthProject, type: "mod" | "modpack" | "resourcepack" | "shader") => {
    if (!window.drain) return;
    setInstalling(project.project_id);
    setNotice(type === "modpack" ? `Скачиваем «${project.title}», моды и загрузчик...` : `Устанавливаем «${project.title}»...`);
    try {
      const opts = type !== "modpack" && activeTargetPack ? { targetInstanceDir: activeTargetPack.instancePath, gameVersion: activeTargetPack.gameVersion, loader: activeTargetPack.loaders?.["fabric-loader"] ? "fabric" : undefined } : undefined;
      const result = await window.drain.modrinth.install(project.project_id, type, gameFolder || undefined, opts);
      if (type === "modpack") await reloadModpacks();
      setNotice(`${result.name}: ${result.note}${opts ? ` (в «${activeTargetPack?.name}»)` : ""}`);
    } catch (error) { setNotice(error instanceof Error ? error.message : "Не удалось установить проект"); }
    finally { setInstalling(null); }
  };
  const chooseGameFolder = async () => {
    const selected = await window.drain?.game.chooseFolder();
    if (selected) { setGameFolder(selected); setNotice(`Выбрана папка: ${selected}`); }
  };

  return <>
    <header className="drain-titlebar" style={{ ["--user-accent" as string]: prefs.accent, ["--user-bg" as string]: prefs.background, ["--user-text" as string]: prefs.text, ["--user-muted" as string]: prefs.muted, ["--user-logo" as string]: prefs.logo, ["--user-border" as string]: prefs.border } as React.CSSProperties}>
      <div className="drain-titlebar-brand"><span className="drain-titlebar-mark" style={{ overflow: "hidden", padding: 0 }}><img src="./icon.png" alt="DL" style={{ width: "100%", height: "100%", objectFit: "cover", borderRadius: 4 }}/></span><b>DrainLauncher</b><span className="drain-titlebar-divider"/><small>MINECRAFT CONTROL</small></div>
      <div className="drain-window-controls">
        <button type="button" aria-label="Свернуть" title="Свернуть" onClick={() => window.drain?.window.minimize()}><Minus size={14}/></button>
        <button type="button" aria-label="Развернуть" title="Развернуть / восстановить" onClick={() => window.drain?.window.toggleMaximize()}><Square size={11}/></button>
        <button type="button" className="drain-close" aria-label="Закрыть" title="Закрыть" onClick={() => window.drain?.window.close()}><X size={15}/></button>
      </div>
    </header>
    <div className={`app-shell ${prefs.sidebar === "right" ? "sidebar-right" : ""} ${prefs.compact ? "sidebar-compact" : ""} ${prefs.animations ? "motion-on" : "motion-off"}`} style={{ ["--user-accent" as string]: prefs.accent, ["--user-bg" as string]: prefs.background, ["--user-surface" as string]: prefs.surface, ["--user-panel" as string]: prefs.panel, ["--user-text" as string]: prefs.text, ["--user-muted" as string]: prefs.muted, ["--user-border" as string]: prefs.border, ["--user-hero" as string]: prefs.hero, ["--user-logo" as string]: prefs.logo, ["--user-radius" as string]: `${prefs.radius}px`, ["--user-scale" as string]: prefs.scale / 100, ["--user-sidebar-width" as string]: `${prefs.sidebarWidth}px` } as React.CSSProperties}>
    <aside className="sidebar">
      <div className="brand"><div className="brand-mark" style={{ overflow: "hidden", padding: 0 }}><img src="./icon.png" alt="DL" style={{ width: "100%", height: "100%", objectFit: "cover" }}/></div><div><b>DrainLauncher</b><small>MINECRAFT CONTROL</small></div></div>
      {prefs.showProfile && <button className="profile profile-clickable" onClick={openAccounts}><div className="avatar">{offlineName ? offlineName.slice(0, 1).toUpperCase() : <UserRound size={20}/>}</div><div><b>{offlineName || "Игрок"}</b><small>{offlineName ? "Локальный профиль" : "Аккаунт не подключён"}</small></div><span className="online-dot"/></button>}
      <div className="nav-caption">РАБОЧЕЕ ПРОСТРАНСТВО</div>
      <nav>{nav.map(item => { const Icon = item.icon; return <button key={item.id} className={section === item.id ? "nav-item active" : "nav-item"} onClick={() => setSection(item.id)}><Icon size={18}/><span>{item.label}</span>{item.id === "updates" && <i className="nav-count">•</i>}</button>; })}</nav>
      <div className="sidebar-bottom">{prefs.showStorage && <div className="storage"><div className="storage-top"><HardDrive size={15}/> <span>Хранилище</span></div><div className="storage-track"><i/></div><small>Папка игры ещё не настроена</small></div>}<div className="version">DrainLauncher <span>v0.3.4</span></div></div>
    </aside>

    <main className="main">
      <header className="topbar"><div className="crumb">DrainLauncher <span>/</span> {title}</div><div className="top-actions"><button className="icon-btn" title="Проверить обновления" onClick={checkUpdates}><RefreshCw size={17}/></button><button className="account-btn" onClick={openAccounts}><UserRound size={16}/> {offlineName || "Аккаунт"}</button></div></header>
      {section === "home" ? <div className="content">
        <section className="version-launcher">
          <div className="version-launcher-head"><div><div className="eyebrow"><span/> MINECRAFT VERSION CENTER</div><h1>Выбери свою версию</h1><p>Официальные релизы, снапшоты и классические версии Minecraft Java Edition.</p></div><div className="version-launcher-logo"><Gamepad2 size={34}/></div></div>
          <div className="version-filters">{[{id:"installed",label:"Установленные"},{id:"release",label:"Релизы"},...(prefs.showSnapshots?[{id:"snapshot",label:"Снапшоты"}]:[]),...(prefs.showBetaAlpha?[{id:"old_beta",label:"Бета"},{id:"old_alpha",label:"Альфа"}]:[])].map(item => <button key={item.id} className={versionFilter === item.id ? "chosen" : ""} onClick={() => { setVersionFilter(item.id); setSelectedVersion(""); setVerSearch(""); }}>{item.label}<small>{(item.id === "installed" ? installedVersionsList.length : gameVersions.filter(v => v.type === item.id).length) || "—"}</small></button>)}</div>
          <div className="version-launcher-controls"><div className="version-select-wrap"><span>ВЕРСИЯ MINECRAFT</span><div className={`custom-ver-dropdown ${verMenuOpen ? "open" : ""}`}>
            <button type="button" className="custom-ver-trigger" onClick={() => setVerMenuOpen(o => !o)} disabled={versionLoading}>
              <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                {selectedVersion || (versionLoading ? "Загружаем версии…" : "Выбери версию")}
                {selectedVersion && installedVersionsList.includes(selectedVersion) && <span className="ver-badge installed">Установлена</span>}
              </span>
              <ChevronDown size={17}/>
            </button>
            {verMenuOpen && (
              <div className="custom-ver-menu">
                <div className="custom-ver-search"><Search size={14}/><input autoFocus value={verSearch} onChange={e => setVerSearch(e.target.value)} placeholder="Поиск версии (например, 1.21.4)..." /></div>
                <div className="custom-ver-list">
                  {visibleVersions.length ? visibleVersions.map(version => {
                    const isInst = installedVersionsList.includes(version.id);
                    return (
                      <button type="button" key={version.id} className={`custom-ver-item ${selectedVersion === version.id ? "selected" : ""}`} onClick={() => { setSelectedVersion(version.id); setVerMenuOpen(false); }}>
                        <b>{version.id}</b>
                        <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          {isInst && <span className="ver-badge installed">Установлена</span>}
                          <span className="ver-badge">{version.type === "release" ? "Релиз" : version.type === "snapshot" ? "Снапшот" : version.type === "old_beta" ? "Бета" : version.type === "old_alpha" ? "Альфа" : "Локальная"}</span>
                        </span>
                      </button>
                    );
                  }) : <div style={{ padding: 14, textAlign: "center", color: "var(--user-muted)", fontSize: 13 }}>Нет версий в этой категории</div>}
                </div>
              </div>
            )}
          </div></div><div className="version-selected-meta"><span>ВЫБРАНО</span><b>{selectedVersion || "—"}</b><small>{gameVersions.find(v => v.id === selectedVersion)?.releaseTime ? new Date(gameVersions.find(v => v.id === selectedVersion)!.releaseTime).toLocaleDateString("ru-RU") : "Официальный манифест Mojang"}</small></div></div>
          <div className="version-launcher-actions"><button className="install-version-btn" onClick={() => void installGameVersion()} disabled={!selectedVersion || versionInstalling || versionLoading}>{versionInstalling ? <Loader2 className="spin" size={19}/> : <Download size={19}/>} {versionInstalling ? "Устанавливаем версию…" : installedVersionsList.includes(selectedVersion) ? "Переустановить версию" : "Установить Minecraft"}</button><button className="play-version-btn" onClick={() => void playGame()} disabled={!selectedVersion}><Play size={20} fill="currentColor"/> Играть</button></div>
          <div className="version-launcher-foot"><span><i/> {selectedVersion && installedVersionsList.includes(selectedVersion) ? `Версия ${selectedVersion} готова к запуску` : installedVersion ? `Установлена ${installedVersion}` : "Выбери версию и установи её"}</span><small>Оффлайн-режим: {offlineName || "ник не выбран"}</small></div>
        </section>
        {notice && <div className="operation-notice"><ShieldCheck size={16}/><span>{notice}</span></div>}
        <div className="section-heading"><div><div className="eyebrow muted">БЫСТРЫЙ ДОСТУП</div><h2>Рабочее пространство</h2></div><button className="text-btn" onClick={() => setSection("settings")}>Настроить <Settings size={15}/></button></div>
        <div className="feature-grid">
          <button className="feature-card" onClick={() => setSection("discover")}><div className="feature-icon purple"><Compass/></div><b>Каталог контента</b><span>Ищи популярные сборки на Modrinth</span><small>ОТКРЫТЬ КАТАЛОГ <span>↗</span></small></button>
          <button className="feature-card" onClick={() => setSection("mods")}><div className="feature-icon blue"><Blocks/></div><b>Управление модами</b><span>Устанавливай и организуй модификации</span><small>МОИ МОДЫ <span>↗</span></small></button>
          <button className="feature-card" onClick={() => setSection("packs")}><div className="feature-icon orange"><Palette/></div><b>Ресурспаки</b><span>Текстуры и визуальные стили</span><small>МОИ РЕСУРСПАКИ <span>↗</span></small></button>
        </div>
        <section className="update-strip"><div className="update-symbol"><RefreshCw size={20}/></div><div className="update-text"><b>Всё актуально? Проверим вместе.</b><span>Проверка обновлений для установленных модов и сборок.</span></div><button className="secondary-btn" onClick={checkUpdates} disabled={checking}>{checking ? "Проверяем…" : "Проверить обновления"} <RefreshCw size={16}/></button></section>
        <div className="notice"><ShieldCheck size={17}/><span>Авторизация Microsoft и запуск доступных аккаунту версий Minecraft. DrainLauncher не обходит лицензионную проверку.</span></div>
      </div> : <div className="content subpage">
        <div className="page-title"><div><div className="eyebrow muted">DRAINLAUNCHER / {section.toUpperCase()}</div><h1>{title}</h1><p>{section === "updates" ? "Единый центр проверки обновлений и совместимости." : "Управляй своим Minecraft в одном удобном месте."}</p></div></div>
        {(section === "mods" || section === "packs" || section === "shaders") && <div className="notice" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}><span>Куда устанавливать:</span><select value={selectedPackDir} onChange={e => setSelectedPackDir(e.target.value)} style={{ padding: "6px 10px", borderRadius: 8, background: "var(--user-panel)", color: "var(--user-text)", border: "1px solid var(--user-border)" }}><option value="">Общая папка (.minecraft)</option>{installedModpacks.map(p => <option key={p.profileDir} value={p.profileDir}>Сборка: {p.name} ({p.gameVersion})</option>)}</select></div>}
        {(section === "discover" || section === "mods" || section === "packs" || section === "shaders") && <div className="search-row"><Search size={18}/><input value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => { if (e.key === "Enter") void searchProjects(); }} placeholder={section === "discover" ? "Поиск сборок Modrinth…" : section === "mods" ? "Поиск модов…" : section === "shaders" ? "Поиск шейдеров…" : "Поиск ресурспаков…"}/><button className="secondary-btn" onClick={() => void searchProjects()} disabled={searching}>{searching ? "Ищем…" : "Найти"}</button></div>}
        {notice && <div className="operation-notice"><ShieldCheck size={16}/><span>{notice}</span></div>}
        {(section === "discover" || section === "mods" || section === "packs" || section === "shaders") && <div className="project-grid">{projects.map(project => <article className="project-card" key={project.project_id}><div className="project-top">{project.icon_url ? <img src={project.icon_url} alt=""/> : <div className="project-placeholder"><Blocks size={22}/></div>}<div><b>{project.title}</b><small>от {project.author}</small></div></div><p>{project.description}</p><div className="project-meta"><span>{project.downloads.toLocaleString("ru-RU")} загрузок</span><span>{project.categories?.slice(0, 2).join(" · ") || "Modrinth"}</span></div><button className="primary-btn" disabled={!!installing} onClick={() => void installProject(project, projectType)}>{installing === project.project_id ? "Устанавливаем…" : section === "discover" ? "Импортировать сборку" : "Установить"}</button></article>)}</div>}
        {section === "updates" && <div className="empty-panel"><div className="empty-icon"><RefreshCw size={27}/></div><h3>Центр обновлений пока не подключён</h3><p>Сейчас можно искать и устанавливать проекты Modrinth. Проверку обновлений уже установленных модов и сборок добавим следующим этапом.</p><button className="primary-btn" onClick={checkUpdates}>{checking ? "Проверяем…" : "Проверить обновления"} <RefreshCw size={17}/></button></div>}
        {section === "library" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <section className="personalize-section">
              <div className="personalize-heading"><div><h2>Создать свою сборку</h2><p>Выбери версию и загрузчик, а затем добавляй моды, ресурспаки и шейдеры.</p></div></div>
              <div className="search-row" style={{ flexWrap: "wrap" }}>
                <input value={newPackName} onChange={e => setNewPackName(e.target.value)} placeholder="Название сборки (например, Моя Fabric 1.21.4)" disabled={creatingPack} />
                <select value={newPackVersion} onChange={e => setNewPackVersion(e.target.value)} disabled={creatingPack} style={{ padding: "10px 12px", borderRadius: 10, background: "var(--user-panel)", color: "var(--user-text)", border: "1px solid var(--user-border)" }}>
                  {(gameVersions.filter(v => v.type === "release").slice(0, 25).length ? gameVersions.filter(v => v.type === "release").slice(0, 25) : [{ id: "1.21.4" }, { id: "1.21.1" }, { id: "1.20.4" }, { id: "1.20.1" }]).map(v => <option key={v.id} value={v.id}>{v.id}</option>)}
                </select>
                <select value={newPackLoader} onChange={e => setNewPackLoader(e.target.value as "fabric" | "vanilla")} disabled={creatingPack} style={{ padding: "10px 12px", borderRadius: 10, background: "var(--user-panel)", color: "var(--user-text)", border: "1px solid var(--user-border)" }}>
                  <option value="fabric">Fabric (с модами)</option>
                  <option value="vanilla">Vanilla (без модов)</option>
                </select>
                <button className="primary-btn" onClick={() => void createCustomPack()} disabled={creatingPack || !newPackName.trim()}>{creatingPack ? "Создаём..." : "+ Создать сборку"}</button>
              </div>
            </section>
            {managedPack && (
              <section className="personalize-section">
                <div className="personalize-heading">
                  <div><h2>Управление: {managedPack.name}</h2><p>Minecraft {managedPack.gameVersion} {managedPack.loaders?.["fabric-loader"] ? `· Fabric ${managedPack.loaders["fabric-loader"]}` : "· Vanilla"}</p></div>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button className="secondary-btn" onClick={() => { setSelectedPackDir(managedPack.profileDir); setSection("mods"); }}>+ Моды</button>
                    <button className="secondary-btn" onClick={() => { setSelectedPackDir(managedPack.profileDir); setSection("packs"); }}>+ Ресурспаки</button>
                    <button className="secondary-btn" onClick={() => { setSelectedPackDir(managedPack.profileDir); setSection("shaders"); }}>+ Шейдеры</button>
                    <button className="secondary-btn" onClick={() => void window.drain?.modpacks.openFolder(managedPack.instancePath)}>Папка</button>
                    <button className="text-btn" onClick={() => setManagedPack(null)}>Закрыть</button>
                  </div>
                </div>
                {(["mods", "resourcepacks", "shaderpacks"] as const).map(folder => (
                  <div key={folder} style={{ marginTop: 12 }}>
                    <b style={{ display: "block", marginBottom: 6 }}>{folder === "mods" ? `Моды (${packFiles.mods.length})` : folder === "resourcepacks" ? `Ресурспаки (${packFiles.resourcepacks.length})` : `Шейдеры (${packFiles.shaderpacks.length})`}</b>
                    {packFiles[folder].length ? <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>{packFiles[folder].map(f => <div key={f} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "8px 12px", borderRadius: 8, background: "var(--user-surface)", border: "1px solid var(--user-border)" }}><span>{f}</span><button className="text-btn" onClick={() => void removeFileFromPack(folder, f)}>Удалить</button></div>)}</div> : <small style={{ color: "var(--user-muted)" }}>Пусто</small>}
                  </div>
                ))}
              </section>
            )}
            {installedModpacks.length ? (
              <div className="project-grid">
                {installedModpacks.map(pack => (
                  <article className="project-card" key={pack.profileDir}>
                    <div className="project-top"><div className="project-placeholder"><Layers3 size={22} /></div><div><b>{pack.name}</b><small>Minecraft {pack.gameVersion} {pack.loaders?.["fabric-loader"] ? `· Fabric ${pack.loaders["fabric-loader"]}` : "· Vanilla"}</small></div></div>
                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: "auto" }}>
                      <button className="primary-btn" style={{ flex: 1 }} disabled={!!launchingPack} onClick={() => void playModpack(pack.profileDir, pack.name)}>{launchingPack === pack.profileDir ? "Запуск…" : "Играть"}</button>
                      <button className="secondary-btn" onClick={() => void openPackManager(pack)}>Настроить</button>
                      <button className="secondary-btn" onClick={() => void deleteModpack(pack)}>Удалить</button>
                    </div>
                  </article>
                ))}
              </div>
            ) : <div className="empty-panel"><div className="empty-icon"><FolderOpen size={27}/></div><h3>Пока нет установленных сборок</h3><p>Создай свою сборку выше или импортируй готовую из каталога.</p></div>}
          </div>
        )}

        {section === "personalize" && <div className="personalize-layout">
          <section className="personalize-section"><div className="personalize-heading"><div><h2>Темы оформления</h2><p>Выбери основу или настрой собственные цвета.</p></div><button className="text-btn" onClick={() => setPrefs(defaults)}><RotateCcw size={14}/> Сбросить всё</button></div>
            <div className="theme-grid">{themePresets.map(t => <button key={t.id} className={`theme-option ${prefs.theme === t.id ? "selected" : ""}`} onClick={() => setPrefs((old: typeof defaults) => ({ ...old, theme: t.id, accent: t.accent, background: t.bg }))}><div className="theme-preview" style={{ background: t.bg }}><i style={{ background: t.accent }}/><i/><i/></div><b>{t.name}</b><span>{prefs.theme === t.id ? "Выбрана" : "Применить"}</span></button>)}</div>
          </section>
          <section className="personalize-section"><div className="personalize-heading"><div><h2>Полная палитра</h2><p>Цвета применяются ко всем экранам, карточкам, кнопкам, плашкам и верхней панели.</p></div></div>
            {[ ["accent","Акцент и активные элементы"], ["background","Основной фон"], ["surface","Боковая панель"], ["panel","Карточки и поля"], ["text","Основной текст"], ["muted","Вторичный текст"], ["border","Границы и разделители"], ["hero","Большая плашка главного меню"], ["logo","Иконка и логотип"] ].map(([key,label]) => <div className="custom-row" key={key}><label>{label}</label><div className="color-control"><input aria-label={label} type="color" value={(prefs as any)[key]} onChange={e => updatePref(key as keyof typeof defaults, e.target.value)}/><code>{(prefs as any)[key]}</code></div></div>)}
          </section>
          <section className="personalize-section"><div className="personalize-heading"><div><h2>Боковая панель</h2><p>Расположение, ширина и вид навигации.</p></div></div>
            <div className="custom-row"><label>Положение</label><div className="segmented"><button className={prefs.sidebar === "left" ? "chosen" : ""} onClick={() => updatePref("sidebar", "left")}>Слева</button><button className={prefs.sidebar === "right" ? "chosen" : ""} onClick={() => updatePref("sidebar", "right")}>Справа</button></div></div>
            <div className="custom-row range-row"><label>Ширина <b>{prefs.sidebarWidth}px</b></label><input type="range" min="190" max="340" step="2" value={prefs.sidebarWidth} onChange={e => updatePref("sidebarWidth", Number(e.target.value))}/></div>
            <div className="custom-row"><label>Компактный режим</label><button className={`switch ${prefs.compact ? "on" : ""}`} onClick={() => updatePref("compact", !prefs.compact)} aria-label="Компактная боковая панель"><i/></button></div>
            <div className="custom-row"><label>Показывать профиль</label><button className={`switch ${prefs.showProfile ? "on" : ""}`} onClick={() => updatePref("showProfile", !prefs.showProfile)}><i/></button></div>
            <div className="custom-row"><label>Показывать хранилище</label><button className={`switch ${prefs.showStorage ? "on" : ""}`} onClick={() => updatePref("showStorage", !prefs.showStorage)}><i/></button></div>
          </section>
          <section className="personalize-section"><div className="personalize-heading"><div><h2>Интерфейс</h2><p>Масштаб, скругления и движение.</p></div></div>
            <div className="custom-row range-row"><label>Масштаб интерфейса <b>{prefs.scale}%</b></label><input type="range" min="80" max="120" step="5" value={prefs.scale} onChange={e => updatePref("scale", Number(e.target.value))}/></div>
            <div className="custom-row range-row"><label>Скругление карточек <b>{prefs.radius}px</b></label><input type="range" min="0" max="24" step="2" value={prefs.radius} onChange={e => updatePref("radius", Number(e.target.value))}/></div>
            <div className="custom-row"><label>Анимации интерфейса</label><button className={`switch ${prefs.animations ? "on" : ""}`} onClick={() => updatePref("animations", !prefs.animations)}><i/></button></div>
          </section>
          <div className="save-note"><ShieldCheck size={16}/> Настройки сохраняются автоматически на этом устройстве.</div>
        </div>}
        {section === "settings" && <div className="settings-card"><div className="setting-row"><div><b>Игровая папка</b><span>{gameFolder || "По умолчанию: стандартная папка .minecraft"}</span></div><button className="secondary-btn" onClick={() => void chooseGameFolder()}><FolderOpen size={16}/> Выбрать</button></div><div className="setting-row"><div><b>Память Java (RAM)</b><span>Выделение оперативной памяти для игры</span></div><b>Авто</b></div><div className="setting-row"><div><b>Локальные профили ({profiles.length})</b><span>{offlineName ? `Активный ник: ${offlineName}` : "Добавь несколько ников и переключайся между ними"}</span></div><button className="secondary-btn" onClick={openAccounts}><UserRound size={16}/> Управлять</button></div><div className="setting-row"><div><b>Показывать снапшоты (Snapshots)</b><span>Тестовые сборки будущих обновлений Minecraft в списке версий</span></div><button className={`switch ${prefs.showSnapshots ? "on" : ""}`} onClick={() => { if (prefs.showSnapshots && versionFilter === "snapshot") setVersionFilter("release"); updatePref("showSnapshots", !prefs.showSnapshots); }} aria-label="Показывать снапшоты"><i/></button></div><div className="setting-row"><div><b>Показывать Бета и Альфа версии</b><span>Классические исторические версии Minecraft (Beta / Alpha)</span></div><button className={`switch ${prefs.showBetaAlpha ? "on" : ""}`} onClick={() => { if (prefs.showBetaAlpha && (versionFilter === "old_beta" || versionFilter === "old_alpha")) setVersionFilter("release"); updatePref("showBetaAlpha", !prefs.showBetaAlpha); }} aria-label="Показывать Бета и Альфа"><i/></button></div><div className="setting-row"><div><b>Аккаунт Microsoft</b><span>Отдельный официальный способ авторизации для лицензированной игры</span></div><span className="muted-status">Не подключён</span></div></div>}
      </div>}
    </main>
    </div>
    {accountOpen && <div className="account-overlay" role="presentation" onMouseDown={e => { if (e.target === e.currentTarget) setAccountOpen(false); }}>
      <section className="account-dialog account-manager" role="dialog" aria-modal="true" aria-labelledby="account-dialog-title">
        <button className="account-dialog-close" onClick={() => setAccountOpen(false)} aria-label="Закрыть"><X size={18}/></button>
        <div className="account-dialog-icon"><UserRound size={24}/></div>
        <div className="eyebrow muted">ПРОФИЛИ ИГРОКА</div>
        <h2 id="account-dialog-title">Мои аккаунты</h2>
        <p>Создавай несколько локальных профилей, выбирай активный ник и возвращайся к нему после перезапуска.</p>
        <div className="profile-list">{profiles.map(profile => <div className={`profile-entry ${activeProfileId === profile.id ? "active" : ""}`} key={profile.id}><button className="profile-select" onClick={() => { setActiveProfileId(profile.id); setAccountOpen(false); setNotice(`Выбран профиль «${profile.name}».`); }}><span className="profile-avatar-small">{profile.name.slice(0,1).toUpperCase()}</span><span><b>{profile.name}</b><small>{activeProfileId === profile.id ? "Активный профиль" : "Локальный профиль"}</small></span></button><button className="profile-delete" title={`Удалить ${profile.name}`} onClick={() => removeOfflineAccount(profile.id)}><X size={15}/></button></div>)}</div>
        <div className="add-profile-heading">Добавить новый ник</div>
        <label className="account-input-label" htmlFor="offline-nickname">Игровой ник</label>
        <input id="offline-nickname" className="account-nickname-input" value={nicknameDraft} onChange={e => { setNicknameDraft(e.target.value); setAccountError(""); }} onKeyDown={e => { if (e.key === "Enter") saveOfflineAccount(); }} placeholder="Например, Steve_123" maxLength={16} autoFocus />
        <small className="account-hint">3–16 символов · латиница, цифры и подчёркивание</small>
        {accountError && <div className="account-error">{accountError}</div>}
        <div className="account-dialog-actions"><button className="secondary-btn" onClick={() => setAccountOpen(false)}>Закрыть</button><button className="primary-btn" onClick={saveOfflineAccount}>Добавить профиль</button></div>
        <div className="account-disclaimer">Локальные профили предназначены для оформления лаунчера. Для запуска Minecraft по-прежнему требуется официальная авторизация и право на игру.</div>
      </section>
    </div>}
  </>;
}

export default App;
