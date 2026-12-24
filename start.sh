#!/bin/bash

# Step 1: Langsung buka port 3000 supaya Replit tidak timeout
node -e "
const http = require('http');
const server = http.createServer((req, res) => {
  res.writeHead(200, {'Content-Type': 'text/html'});
  res.end('<html><body style=\"font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;background:#1e40af\"><div style=\"text-align:center;color:white\"><h2>⚙️ Loading Vintech...</h2><p>Sedang mempersiapkan aplikasi, mohon tunggu 30-60 detik</p><p id=\"t\"></p><script>let s=0;setInterval(()=>{s++;document.getElementById(\"t\").textContent=s+\" detik\"},1000)</script></div></body></html>');
});
server.listen(3000, '0.0.0.0', () => console.log('Port 3000 open - loading screen active'));
setTimeout(() => { server.close(); }, 120000);
" &

LOADER_PID=$!

# Step 2: Install & build
echo "Installing dependencies..."
npm install --silent

echo "Building..."
npm run build

# Step 3: Kill loader, start real server
kill $LOADER_PID 2>/dev/null
echo "Starting production server..."
npx serve -s dist -l 3000 --no-clipboard
