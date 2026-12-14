const { app, BrowserWindow } = require('electron')
app.commandLine.appendSwitch('remote-debugging-port', '0')
app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: 960, height: 720, useContentSize: true, frame: false, show: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  })
  console.log(JSON.stringify({electron:process.versions.electron,chrome:process.versions.chrome,sandbox:true,display:process.env.DISPLAY}))
  await win.loadURL(process.env.ORCA_CALENDAR_FIXTURE_URL)
})
app.on('window-all-closed', () => app.quit())
