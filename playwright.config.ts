import {defineConfig} from '@playwright/test';
export default defineConfig({testDir:'tests',testMatch:'*.spec.ts',use:{baseURL:'http://127.0.0.1:3000',headless:true},webServer:[
 {command:'npm run dev',url:'http://127.0.0.1:3000',reuseExistingServer:true},
 {command:'npm run build && npm run preview -- --port 3011 --strictPort --base /trocki-cafe/',url:'http://127.0.0.1:3011/trocki-cafe/',reuseExistingServer:true},
],reporter:'list'});
