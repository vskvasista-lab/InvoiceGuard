import { defineConfig } from '@playwright/test';
import { existsSync } from 'node:fs';
const chrome=process.env.CHROME_PATH || (process.platform==='win32' && existsSync('C:/Program Files/Google/Chrome/Application/chrome.exe')?'C:/Program Files/Google/Chrome/Application/chrome.exe':undefined);
export default defineConfig({
  testDir:'./tests/browser',fullyParallel:false,workers:1,timeout:60000,
  use:{baseURL:'http://127.0.0.1:5174',headless:true,launchOptions:{executablePath:chrome},viewport:{width:1440,height:960}},
  webServer:[
    {command:'node tests/browser-server.js',url:'http://127.0.0.1:4021/api/health',timeout:60000},
    {command:'npm run client -- --port 5174 --bypass-lock',url:'http://127.0.0.1:5174',env:{VITE_API_BASE_URL:'http://127.0.0.1:4021/api'}}
  ]
});
