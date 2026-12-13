# 3D Model Üretim Rehberi ve Entegrasyon Kontrol Listesi

## 1. Ortak stil cümlesi (her prompta ekle)
**EN:** `stylized tactical sci-fi, clean hard-surface, strong readable silhouette, beveled edges, clear primary/secondary/tertiary forms, PBR materials (matte polymer, painted metal, glass, controlled emissive accents), low-to-mid poly, clean topology, game-ready, neutral background, no text, no logo`
**TR:** `stilize taktiksel bilimkurgu, temiz sert yüzey, güçlü okunabilir silüet, pahlı kenarlar, net birincil/ikincil/üçüncül formlar, PBR malzemeler, oyuna hazır, temiz topoloji, nötr arka plan, yazı ve logo yok`

## 2. Kategori şablonları ([KÖŞELİ] alanları değiştir)
**Ajan:** `Full-body [ROL] agent, A-pose, [ANA RENK] armor with [VURGU RENK] emissive trim, broad shoulder pads, distinct helmet/head shape, tapered waist, boots with armor plates, 12-20k tris, separate materials for cloth/armor/emissive, facing +Z. + ortak stil`
**Tüfek (yan görünüm):** `[İSİM] assault rifle, side view then 3/4 view, receiver, top picatinny rail, handguard with vents, muzzle brake, angled magazine, pistol grip, stock, holographic sight frame, [VURGU RENK] stripe, 3-6k tris, barrel pointing -Z, origin at grip. + ortak stil`
**Tabanca / SMG / Keskin nişancı / Bıçak:** aynı şablon; uzunluk ve ayırt edici parça (susturucu, dürbün, tambur şarjör, kanlı oluk) belirt.
**Spike:** `Hexagonal base plate, four hydraulic clamps, central rotating crystal core, LED energy lines, stable footprint 0.6m wide, iconic readable shape, red emissive core. + ortak stil`
**Siper/çevre:** `Modular [KONTEYNER/BARİYER/RAMPA/SÜTUN], clean right-angle corners with corner guards, low silhouette clutter, does not block sightlines, tileable edges, 500-2000 tris. + ortak stil`

## 3. GLB içe aktarma standardı
- Ölçek: ajan boyu 1.84 m (projede `HEIGHT`); taban `boundingBox.min.y = 0`; ileri yön +Z (kod `rotation.y = π` ile -Z'ye çevirir).
- Kemikler `mixamorig*` adlı olmalı (characterModels.js bunu bekler).
- Malzeme: `metalness ≤ .15` (ortam haritası yok), dokular sRGB değil lineer okunur (projede böyle ayarlı).
- Yeni ajan için: `agents.js` içindeki `ROSTER_META`'ya satır ekle, `characterModels.js` `MODEL_FILES`'a dosya adını ekle.
- Dosya boyutu: bu projedeki GLB'ler 6–13 MB. Hedef <3 MB: `npx gltf-transform optimize in.glb out.glb --texture-compress webp`.

## 4. Test kontrol listesi
1. `npm install && npm start`, `http://localhost:3000`.
2. Pratik modu: ateş et → namlu ışığı, mermi izi, kurşun izi, kafa vuruşunda kırmızı hitmarker ve hasar sayısı; ateşi bırakınca nişan yumuşakça iner.
3. ESC → Ayarlar → Ses kaydırıcısı ve Sessiz kutusu.
4. Site A/B'de F ile spike kur: yerde ilerleme halkası; kurulunca dönen çekirdek, son 10 sn'de hızlanan nabız.
5. İki sekmeyle oda kur; sunucuyu durdur → "BAĞLANTI KOPTU" ekranı çıkmalı (donmamalı).
6. FPS/bellek: DevTools → Performance; `renderer.info.render.calls` (hedef <250) ve `renderer.info.memory` (uzun oyunda sabit kalmalı).

## 5. İkinci tur eklemeleri için ek testler
7. Sol üstte dönen mini harita: yeşil = takım arkadaşı, sarı kare = kurulu spike; pratik modunda kırmızı = botlar.
8. İki oyuncuyla: diğerinin ateşinde namlu alevi, yürürken mesafeye göre kısılan adım sesi, kurma/çözmede zemindeki halka.
9. Can < 35'te kırmızı kenar vinyeti; can ve zırh çubukları; ulti dolunca X kutusu parlar.
10. ESC → Grafik: Düşük / Orta / Yüksek. "FPS / çizim sayacı" ile çizim çağrısı ve üçgen sayısını izle.
11. Hasar alınca saldıranın yönünde kırmızı yay görünmeli (iki sekmeyle test et); sunucu `hp` olayına `by` alanı eklendi.
12. Ayarları değiştirip sayfayı yenile: ses, sessiz, grafik, FPS sayacı, nişangâh korunmalı (`localStorage: br_cfg`).
13. Gökyüzü: bulutlu kubbe, güneş diski gölge ışığıyla aynı yönde olmalı.
14. FPS sayacı açıkken çevrimiçi modda gecikme (ms) de görünür.
15. Sunucu artık `pos` verisini kırpıyor (harita sınırı ±150, yükseklik −2..40, pitch ±1.6); bozuk paket göndermek sunucuyu çökertmemeli.

## 6. Sorun giderme: "tuşlar çalışmıyor"
- Sayfayı **Ctrl+F5** ile sert yenile (eski önbellek eski betikleri tutabilir).
- Oyuna girince ekrana **bir kez tıkla**: fare kilidi (pointer lock) olmadan oyun girdi almaz.
- Ekranın altında **kırmızı hata bandı** çıkarsa metni olduğu gibi paylaş; hangi dosyada/satırda olduğunu gösterir.
- three.js, GLTFLoader ve SkeletonUtils artık `public/vendor/` altında yerel; CDN engeli oyunu bozmaz.
- Oyun döngüsü hata yakalamalıdır: bir hata olsa bile çizim ve girdi durmaz.

## 7. Üçüncü tur eklemeleri
16. Pratik modunda botlar görüş hattı varsa ateş eder (mesafeye bağlı isabet, zırh etkisi, ölüm → 3 sn sonra yeniden doğma). ESC → Pratik → "Botlar ateş etsin" ile kapatılır.
17. GLB'ler 1024 px dokuya indirildi (clove, phoenix, reyna, sage): modeller 48 MB → 34 MB; 5 modelin hepsi 7 animasyonla yüklendi. Jett yeniden kodlanınca büyüdüğü için dokunulmadı.
18. Fare kilidi yoksa ekranda "▶ OYUNA TIKLA" uyarısı ve tuş özeti görünür; kilit alınınca kaybolur. ESC menüsünde KONTROLLER listesi var.
19. Pratik botları oyuncuya doğru yumuşakça döner (uzaktaki oyuncularla aynı yaw kuralı).

## 8. Çökme analizi (bulgular)
- **Test tarayıcısındaki çökme:** Gerçek fare kilidi (pointer lock) + girdi, headless Chromium'u çöktürüyordu. Kilit isteği kapatılınca 25 sn / 165 girdi olayı sorunsuz geçti. Oyun kodu değil, test ortamı sorunuydu (dokunulmamış orijinal projede de aynıydı).
- **Gerçek render ile doğrulananlar:** WASD yönleri doğru, nişanlı atış bota hasar veriyor (100→74), sayfa hatası yok.
- **Bellek:** 70 sn sürekli ateş/hareket/silah değişimi: JS heap 64 MB sabit, geometri 228→234, doku 55→56, DOM sabit → sızıntı yok.
- **Maliyet:** pratik modda ~270 çizim çağrısı, ~140k üçgen, modellerin dokuları 1024 px (toplam ~146 MB GPU).
- **Yeni dayanıklılık:** WebGL bağlamı kaybolursa (`webglcontextlost`) uyarı gösterilir, geri gelince düşük kaliteyle devam edilir. FPS iki ölçüm (3 sn) üst üste 28'in altında kalırsa grafik otomatik bir kademe düşer ve ayar kaydedilir.

## 9. Oynanabilir sürüm — doğrulananlar
- Gerçek render + taklit fare kilidi: WASD, atış/hasar, bot karşılığı, minimap, spike modeli ve halkası görsel olarak kontrol edildi.
- İki oyunculu çevrimiçi akış uçtan uca: oda kur → katıl → Takım B → hazır → maç başlar → karşılıklı görünür → konum senkronu birebir.
- README.md, start.bat ve start.sh eklendi. Üst çubuk dar ekranda tek satır, mini harita küçülür.
