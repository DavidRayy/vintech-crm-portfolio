# Step by Step Install Vintech CRM

---

**STEP 1 — Extract zip:**
```bash
unzip zipFile.zip && cp -r vintech_v22/. . && rm -rf vintech_v22 zipFile.zip
```
Ketik **A** jika ada pertanyaan overwrite

---

**STEP 2 — Buat .env:**
```bash
cat > .env << 'ENVEOF'
VITE_SUPABASE_URL=https://KODE_PROYEK_ANDA.supabase.co
VITE_SUPABASE_ANON_KEY=isi_anon_key_anda
VITE_N8N_BOT_WEBHOOK=https://domain-anda.example/webhook/ID_ANDA
VITE_N8N_MANUAL_WEBHOOK=https://domain-anda.example/webhook/ID_ANDA
VITE_N8N_MEDIA_WEBHOOK=https://domain-anda.example/webhook/ID_ANDA
VITE_WA_INSTANCE=Test
VITE_EVOLUTION_API_URL=https://domain-anda.example
VITE_EVOLUTION_API_KEY=ID_ANDA
ENVEOF
```

---

**STEP 3 — Install & Build:**
```bash
npm install && npm run build
```
Tunggu sampai muncul **"built in X.XXs"**

---

**STEP 4 — Jalankan:**
```bash
node server.cjs
```
Setelah muncul **"Vintech CRM ready on port 3000"** → tap **⏹ Stop → ▶ Run**

---

**SELESAI** ✅ Preview langsung muncul
