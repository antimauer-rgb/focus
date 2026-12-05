import { invoke } from "@tauri-apps/api/core";

export type Engine = "paper" | "purpur" | "folia" | "fabric" | "vanilla";
export type ServerStatus = "OFFLINE" | "STARTING" | "ONLINE" | "STOPPING";

export interface Profile {
  id: string;
  username: string;
  avatar: string | null;
  localOnly: boolean;
  premium: boolean;
  uuid: string | null;
  remember: boolean;
  created: string;
}

export interface Settings {
  javaPath: string | null;
  ramMb: number;
  aikarFlags: boolean;
  jvmArgs: string;
  autoEula: boolean;
  sounds: boolean;
  volume: number;
  blur: number;
  glow: boolean;
  minimizeToTray: boolean;
  language: "pl" | "en";
  performanceMode: boolean;
  clientRamMb: number;
  perfAutoSet: boolean;
}

export interface ServerMeta {
  name: string;
  engine: Engine;
  mcVersion: string;
  build: string;
  jar: string;
  port: number;
  ramMb: number | null;
  created: string;
}

export interface StatusInfo {
  server: string;
  status: ServerStatus;
  startedAt: number | null;
  players: number;
}

export interface LogLine {
  server: string;
  line: string;
  stream: "stdout" | "stderr" | "input" | "focus";
  ts: number;
}

export interface Progress {
  id: string;
  label: string;
  downloaded: number;
  total: number;
  percent: number;
  speed: number;
  done: boolean;
  error: string | null;
}

export interface Bootstrap {
  settings: Settings;
  servers: ServerMeta[];
  activeServer: string | null;
  focusRoot: string;
  totalRamMb: number;
}

export interface HostStats { cpu: number; usedMb: number; totalMb: number }
export interface ProcStats { running: boolean; cpu: number; memoryMb: number; allocatedMb: number }
export interface JavaInstall { path: string; version: string; major: number }
export interface NetworkInfo { lanIp: string | null; online: boolean }

export interface ModHit {
  projectId: string;
  slug: string;
  title: string;
  author: string;
  description: string;
  downloads: number;
  iconUrl: string | null;
  categories: string[];
}
export interface SearchResult { hits: ModHit[]; total: number; supported: boolean; folder: string }

export interface FileEntry { name: string; path: string; isDir: boolean; size: number; modified: number }
export interface Prop { key: string; value: string }
export interface BackupInfo { file: string; size: number; created: number }
export interface BackupProgress { server: string; kind: "create" | "restore"; percent: number; current: string; done: boolean; error: string | null }

export interface PlayitState { running: boolean; installed: boolean; claimUrl: string | null; addresses: string[]; lastLines: string[] }
export interface SftpStatus { running: boolean; server: string | null; port: number; username: string; password: string; clients: number; exposePlayit: boolean }

export interface ScheduleRule {
  id: string;
  server: string;
  kind: "restart" | "backup" | "command";
  command: string;
  mode: "interval" | "daily";
  intervalMinutes: number;
  time: string;
  days: number[];
  enabled: boolean;
  lastRun: number | null;
}

export interface ClientState {
  state: "idle" | "preparing" | "running";
  stage: string;
  done: number;
  total: number;
  version: string | null;
  error: string | null;
  mods: string[];
  shaders: string[];
  packs?: string[];
}

export interface ServerPluginState {
  server: string;
  state: "on" | "off" | "none";
  compatible: boolean;
  running: boolean;
}
export interface CustomPluginInfo {
  id: string;
  name: string;
  version: string;
  target: string;
  description: string;
  features: string[];
  commands: string[];
  size: number;
  built: boolean;
  servers: ServerPluginState[];
}

export interface SftpProfile {
  id: string;
  name: string;
  host: string;
  port: number;
  username: string;
  password: string | null;
  keyPath: string | null;
}
export interface FsEntry {
  name: string;
  path: string;
  isDir: boolean;
  size: number;
  modified: number | null;
}
export interface SftpConnectResult {
  id: string;
  home: string;
  fingerprint: string;
  firstTime: boolean;
}
export type SharePerm = "console" | "power" | "plugins" | "config" | "files" | "backups";
export interface Share {
  id: string;
  server: string;
  label: string;
  token: string;
  perms: SharePerm[];
  full: boolean;
  enabled: boolean;
  created: string;
  lastUsed: number | null;
}
export interface ShareOverview {
  shares: Share[];
  port: number;
  running: boolean;
  lanIp: string | null;
}
export interface RemoteServer {
  id: string;
  server: string;
  owner: string;
  host: string;
  port: number;
  token: string;
  perms: SharePerm[];
  full: boolean;
  engine: string;
  mcVersion: string;
  added: string;
}

export const api = {
  // auth
  listProfiles: () => invoke<Profile[]>("list_profiles"),
  register: (username: string, password: string, remember: boolean) => invoke<Profile>("register", { username, password, remember }),
  login: (username: string, password: string, remember: boolean) => invoke<Profile>("login", { username, password, remember }),
  autoLogin: () => invoke<Profile | null>("auto_login"),
  loginSaved: (id: string) => invoke<Profile>("login_saved", { id }),
  removeProfile: (id: string) => invoke<void>("remove_profile", { id }),
  msLogin: () => invoke<Profile>("ms_login"),
  continueLocal: () => invoke<Profile>("continue_local"),
  switchProfile: (id: string) => invoke<Profile>("switch_profile", { id }),
  updateProfile: (id: string, username?: string, avatar?: string) => invoke<Profile>("update_profile", { id, username, avatar }),
  logout: () => invoke<void>("logout"),
  // app
  bootstrap: () => invoke<Bootstrap>("bootstrap"),
  saveSettings: (settings: Settings) => invoke<Settings>("save_settings", { settings }),
  setActiveServer: (name: string | null) => invoke<void>("set_active_server", { name }),
  listServers: () => invoke<ServerMeta[]>("list_servers"),
  setServerRam: (name: string, ramMb: number | null) => invoke<void>("set_server_ram", { name, ramMb }),
  deleteServer: (name: string) => invoke<void>("delete_server", { name }),
  openPath: (path: string) => invoke<void>("open_path", { path }),
  openUrl: (url: string) => invoke<void>("open_url", { url }),
  hostStats: () => invoke<HostStats>("host_stats"),
  networkInfo: () => invoke<NetworkInfo>("network_info"),
  scanJava: () => invoke<JavaInstall[]>("scan_java"),
  checkJava: (path: string) => invoke<JavaInstall>("check_java", { path }),
  closeWindow: () => invoke<void>("close_window"),
  // server process
  startServer: (name: string) => invoke<void>("start_server", { name }),
  stopServer: (name: string) => invoke<void>("stop_server", { name }),
  restartServer: (name: string) => invoke<void>("restart_server", { name }),
  sendCommand: (name: string, command: string) => invoke<void>("send_command", { name, command }),
  serverStatus: (name: string) => invoke<StatusInfo>("server_status", { name }),
  allStatuses: () => invoke<StatusInfo[]>("all_statuses"),
  serverLogs: (name: string) => invoke<LogLine[]>("server_logs", { name }),
  serverStats: (name: string) => invoke<ProcStats>("server_stats", { name }),
  // engines
  engineVersions: (engine: Engine) => invoke<string[]>("engine_versions", { engine }),
  createServer: (name: string, engine: Engine, version: string, ramMb: number | null) => invoke<ServerMeta>("create_server", { name, engine, version, ramMb }),
  installEngine: (name: string, engine: Engine, version: string) => invoke<ServerMeta>("install_engine", { name, engine, version }),
  // modrinth
  modrinthSearch: (server: string, query: string, category: string | null, offset = 0) => invoke<SearchResult>("modrinth_search", { server, query, category, offset }),
  modrinthInstall: (server: string, projectId: string) => invoke<string>("modrinth_install", { server, projectId }),
  installedAddons: (server: string) => invoke<{ file: string; size: number }[]>("installed_addons", { server }),
  // files
  listDir: (server: string, path: string) => invoke<FileEntry[]>("list_dir", { server, path }),
  readTextFile: (server: string, path: string) => invoke<string>("read_text_file", { server, path }),
  writeTextFile: (server: string, path: string, content: string) => invoke<void>("write_text_file", { server, path, content }),
  createFolder: (server: string, path: string) => invoke<void>("create_folder", { server, path }),
  renamePath: (server: string, from: string, to: string) => invoke<void>("rename_path", { server, from, to }),
  deletePath: (server: string, path: string) => invoke<void>("delete_path", { server, path }),
  uploadFiles: (server: string, path: string, sources: string[]) => invoke<number>("upload_files", { server, path, sources }),
  readProperties: (server: string) => invoke<Prop[]>("read_properties", { server }),
  writeProperties: (server: string, props: Prop[]) => invoke<void>("write_properties", { server, props }),
  // backups
  createBackup: (server: string) => invoke<string>("create_backup", { server }),
  listBackups: (server: string) => invoke<BackupInfo[]>("list_backups", { server }),
  restoreBackup: (server: string, file: string) => invoke<void>("restore_backup", { server, file }),
  deleteBackup: (server: string, file: string) => invoke<void>("delete_backup", { server, file }),
  // playit
  playitStatus: () => invoke<PlayitState>("playit_status"),
  playitStart: () => invoke<PlayitState>("playit_start"),
  playitStop: () => invoke<void>("playit_stop"),
  // sftp
  sftpStatus: () => invoke<SftpStatus>("sftp_status"),
  sftpStart: (server: string) => invoke<SftpStatus>("sftp_start", { server }),
  sftpStop: () => invoke<SftpStatus>("sftp_stop"),
  sftpUpdateSettings: (username: string, port: number, exposePlayit: boolean) => invoke<SftpStatus>("sftp_update_settings", { username, port, exposePlayit }),
  sftpRegeneratePassword: () => invoke<SftpStatus>("sftp_regenerate_password"),
  // custom plugins
  customPlugins: () => invoke<CustomPluginInfo[]>("custom_plugins_list"),
  customPluginSet: (server: string, id: string, enabled: boolean) => invoke<string>("custom_plugin_set", { server, id, enabled }),
  customPluginExportSource: (id: string) => invoke<string>("custom_plugin_export_source", { id }),
  // sftp client
  sftpConnect: (a: { host: string; port: number; username: string; password?: string | null; keyPath?: string | null; passphrase?: string | null }) =>
    invoke<SftpConnectResult>("sftp_client_connect", a),
  sftpDisconnect: (id: string) => invoke<void>("sftp_client_disconnect", { id }),
  sftpLs: (id: string, path: string) => invoke<FsEntry[]>("sftp_client_ls", { id, path }),
  sftpUpload: (id: string, localPaths: string[], remoteDir: string) => invoke<number>("sftp_client_upload", { id, localPaths, remoteDir }),
  sftpDownload: (id: string, remotePaths: string[], localDir: string) => invoke<number>("sftp_client_download", { id, remotePaths, localDir }),
  sftpDelete: (id: string, paths: string[]) => invoke<void>("sftp_client_delete", { id, paths }),
  sftpRename: (id: string, from: string, to: string) => invoke<void>("sftp_client_rename", { id, from, to }),
  sftpMkdir: (id: string, path: string) => invoke<void>("sftp_client_mkdir", { id, path }),
  sftpReadText: (id: string, path: string) => invoke<string>("sftp_client_read_text", { id, path }),
  sftpWriteText: (id: string, path: string, content: string) => invoke<void>("sftp_client_write_text", { id, path, content }),
  sftpProfiles: () => invoke<SftpProfile[]>("sftp_profiles_list"),
  sftpProfileSave: (profile: SftpProfile) => invoke<SftpProfile>("sftp_profile_save", { profile }),
  sftpProfileDelete: (id: string) => invoke<void>("sftp_profile_delete", { id }),
  sftpForgetHost: (host: string, port: number) => invoke<void>("sftp_forget_host", { host, port }),
  localLs: (path: string) => invoke<FsEntry[]>("local_ls", { path }),
  // sharing (owner)
  shareList: () => invoke<ShareOverview>("share_list"),
  shareCreate: (server: string, label: string, perms: SharePerm[], full: boolean) => invoke<Share>("share_create", { server, label, perms, full }),
  shareUpdate: (id: string, perms: SharePerm[], full: boolean, enabled: boolean) => invoke<Share>("share_update", { id, perms, full, enabled }),
  shareDelete: (id: string) => invoke<void>("share_delete", { id }),
  shareSetPort: (port: number) => invoke<void>("share_set_port", { port }),
  shareInviteCode: (id: string, host: string) => invoke<string>("share_invite_code", { id, host }),
  // sharing (friend)
  remoteAdd: (code: string) => invoke<RemoteServer>("remote_add", { code }),
  remoteList: () => invoke<RemoteServer[]>("remote_list"),
  remoteRemove: (id: string) => invoke<void>("remote_remove", { id }),
  remoteCall: <T = unknown>(id: string, cmd: string, args?: Record<string, unknown>) => invoke<T>("remote_call", { id, cmd, args: args ?? null }),
  // minecraft client
  launchMinecraft: (server: string) => invoke<void>("launch_minecraft", { server }),
  killMinecraft: () => invoke<void>("kill_minecraft"),
  clientStatus: () => invoke<ClientState>("client_status"),
  // scheduler
  listSchedules: (server: string) => invoke<ScheduleRule[]>("list_schedules", { server }),
  saveSchedule: (rule: ScheduleRule) => invoke<ScheduleRule>("save_schedule", { rule }),
  deleteSchedule: (id: string) => invoke<void>("delete_schedule", { id }),
};

export const errMsg = (e: unknown) => (typeof e === "string" ? e : e instanceof Error ? e.message : JSON.stringify(e));
