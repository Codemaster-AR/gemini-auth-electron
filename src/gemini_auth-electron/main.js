import { app, BrowserWindow, ipcMain, shell } from 'electron';
import path from 'path';
import http from 'http';
import { fileURLToPath } from 'url';
import { OAuth2Client } from 'google-auth-library';
import fs from 'fs';

// 1. Properly handle path directories for ES Modules ("type": "module")
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let mainWindow;
let server;
let isAuthenticated = false; // Simple toggle flag for state

// 2. Load credentials from your client_secret.json file
const credentialsPath = path.join(__dirname, 'client_secret.json');
const credentials = JSON.parse(fs.readFileSync(credentialsPath));
const { client_id, client_secret, redirect_uris } = credentials.installed;

// Create the initial baseline OAuth client instance
const baseRedirectUri = redirect_uris[0] || 'http://localhost';
const oAuth2Client = new OAuth2Client(client_id, client_secret, baseRedirectUri);

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 850,
    height: 650,
    show: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });

  mainWindow.loadFile('index.html');
  
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
  });
}

// IPC Channel 1: Handle OAuth Exchange Handshake
ipcMain.handle('auth:login', async () => {
  return new Promise((resolve, reject) => {
    
    // Create the temporary callback catch server
    server = http.createServer(async (req, res) => {
      try {
        // FIX: Ignore secondary background requests (like favicon.ico) so we only parse the code once
        if (!req.url.includes('code=')) {
          res.writeHead(404);
          res.end();
          return;
        }

        const urlParams = new URL(req.url, 'http://localhost').searchParams;
        const code = urlParams.get('code');

        // Send a visual completion state back to the Safari tab
        res.writeHead(200, { 'Content-Type': 'text/html' });
        res.end(`
          <div style="font-family: -apple-system, sans-serif; text-align: center; padding-top: 80px; background: #0f172a; color: #fff; height: 100vh; margin: 0;">
            <h1 style="color: #38bdf8;">Authentication Successful!</h1>
            <p style="color: #94a3b8;">You can safely close this tab now.</p>
          </div>
        `);
        
        // Shut down the local authentication listener safely
        server.close();

        // Trade the authentication code back to Google for authorization tokens
        const { tokens } = await oAuth2Client.getToken(code);
        oAuth2Client.setCredentials(tokens);
        
        isAuthenticated = true;

        // Everything succeeded cleanly, notify the UI now!
        resolve({ success: true });

      } catch (err) {
        if (!res.headersSent) {
          res.writeHead(500);
          res.end('Auth handshake failed');
        }
        reject(err);
      }
    });

    // 3. Open server on port 0 -> Forces macOS to pick a completely vacant port automatically
    server.listen(0, 'localhost', () => {
      const assignedPort = server.address().port;
      console.log(`[Auth Proxy] Listening safely on loopback port: ${assignedPort}`);

      // Map the runtime redirect address directly to our assigned local port
      const dynamicRedirectUri = `http://localhost:${assignedPort}`;
      oAuth2Client.redirectUri = dynamicRedirectUri;

      // Generate the official authentication URL with explicitly passed parameters
      const authorizeUrl = oAuth2Client.generateAuthUrl({
        access_type: 'offline',
        scope: ['https://www.googleapis.com/auth/generative-language.tuning'],
        prompt: 'consent',
        redirect_uri: dynamicRedirectUri
      });

      // 4. Fire up the user's default system browser 
      shell.openExternal(authorizeUrl);
    });
  });
});

// IPC Channel 2: Execute Prompts Using the Authenticated OAuth Client Instance
ipcMain.handle('gemini:chat', async (event, prompt) => {
  if (!isAuthenticated) {
    return { success: false, error: 'Client not authenticated. Please log in first.' };
  }
  
  try {
    // 🟢 DYNAMIC SOLUTION: Securely request a live access token from the authenticated client context
    const tokenResponse = await oAuth2Client.getAccessToken();
    const accessToken = tokenResponse.token;

    // Direct fetch pipeline to the tuning/generative API utilizing the Access Token parameter natively
    const targetUrl = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';
    
    const response = await fetch(targetUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${accessToken}`
      },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }]
      })
    });

    const data = await response.json();

    if (data.error) {
      throw new Error(data.error.message || 'API Execution Error');
    }

    const aiText = data.candidates?.[0]?.content?.parts?.[0]?.text || 'No response context returned.';
    return { success: true, text: aiText };

  } catch (error) {
    console.error('Gemini API Error:', error);
    return { success: false, error: error.message };
  }
});

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});