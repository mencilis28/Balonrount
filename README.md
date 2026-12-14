# Balonrount (VALO3D) — Çalıştırma

## Hızlı başlangıç
1. Node.js 18+ kur (https://nodejs.org).
2. **Windows:** `start.bat` dosyasına çift tıkla. **Mac/Linux:** `./start.sh`.
   (Elle: `npm install` sonra `npm start`, tarayıcıda `http://localhost:3000`.)
3. **Pratik** ile tek başına dene, ya da oda kur (isteğe bağlı şifre) / sunucu tarayıcısından katıl. Aynı ağda: `http://<senin-ip>:3000`.
4. Oyuna girince **ekrana bir kez tıkla** (fare kilidi). Kilit yoksa ekranda "▶ OYUNA TIKLA" uyarısı çıkar.

## Çevrimiçi maç
Oda kur → diğer oyuncu kodla katılır → **bir oyuncu Takım B'yi seçer** (her takımda en az 1 kişi gerekir) → herkes HAZIR.

## Kontroller
WASD hareket · Shift yavaş yürü · Boşluk zıpla · Sol tık ateş · Sağ tık nişan · R şarjör · B market · Q E C X yetenek · F spike kur/çöz · 1 2 3 silah · 4 spike · Tab skor · F3 FPS sayacı · ESC menü/ayarlar.

## Harita: VALORANT Ascent (GLB)
- `public/models/ascent_map.glb` (Draco), `public/js/map.js` içinde `GLTFLoader + DRACOLoader` ile yüklenir; çarpışma `public/js/collision.js` (üçgen ızgarası).
- three.js, GLTFLoader ve SkeletonUtils **yerel** (`public/vendor/`). Draco çözücü de artık yerel (`public/vendor/draco/`), internet gerekmez.
- Spawn / site / bot noktaları `ASCENT` (map.js) ve `ECON.SITES` (weapons.js) içindedir. Konsoldan doğrulama: `MapGen.spawn('A',0)`, `MapGen.botSpots()`, `MapGen.offY`.

## Ayarlar (ESC → Ayarlar)
Ses/sessiz, grafik (Düşük/Orta/Yüksek + ayrıntılı çözünürlük, mesafe, FOV, gölge, FPS sınırı), FPS/çizim sayacı, nişangâh, hassasiyet, **pratikte botların ateşi**. Ayarlar tarayıcıda saklanır (`br_cfg`). FPS 3 sn boyunca 28'in altında kalırsa grafik otomatik bir kademe düşer.

## Sorun giderme
- Ekranın altında kırmızı bant çıkarsa metni bildir (hangi dosya/satır olduğunu gösterir).
- Sayfayı Ctrl+F5 ile yenile.
- WebGL bağlamı kaybolursa oyun donmaz; geri gelince düşük kaliteyle devam eder.
- Başka port: `PORT=3001 node server.js` (Windows: `set PORT=3001 && node server.js`).

## Geliştirici modu
Hile/test menüsü varsayılan olarak **kapalı**. Açmak için sunucuyu `ALLOW_CHEATS=1 node server.js` ile başlat ve oyunu `http://localhost:3000/?dev` ile aç (INS tuşu).

## Pratik botları
Botlar artık oyuncuyu görünce kısa bir reaksiyon süresi bekler, ardından yanlara kaçınarak (strafe) ateş eder.

**Bot zorluğu:** ESC → Ayarlar → PRATİK bölümünden Kolay / Normal / Zor seç (hasar, isabet, ateş sıklığı ve tepki süresi değişir).
