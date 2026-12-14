const { app, BrowserWindow } = require('electron')
if (process.env.ORCA_BACKGROUND_LAUNCH !== '1' || process.env.ORCA_MCP_FIXTURE_ISOLATED_DISPLAY !== '1' || !process.env.DISPLAY) {
  throw new Error('This proof runs only on its isolated CI display')
}
app.commandLine.appendSwitch('remote-debugging-port', '0')
app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 1200, height: 900, useContentSize: true, frame: false, show: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  })
  console.log(JSON.stringify({ electron: process.versions.electron, chrome: process.versions.chrome, sandbox: true, display: process.env.DISPLAY }))
  await win.loadURL(process.env.ORCA_MCP_FIXTURE_URL)
})
app.on('window-all-closed', () => app.quit())
