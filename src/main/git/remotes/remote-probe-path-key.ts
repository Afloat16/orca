/** Only native Windows separators are aliases; preserve case and WSL's POSIX path bytes. */
export function remoteProbeRepoPathKey(repoPath: string, wslDistro?: string): string {
  return process.platform === 'win32' && !wslDistro ? repoPath.replaceAll('/', '\\') : repoPath
}
