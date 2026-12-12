# Balonrount
## Harita: VALORANT Ascent (GLB)
- `public/models/ascent_map.glb` (Draco) `public/js/map.js` içinde `GLTFLoader + DRACOLoader` ile yüklenir; çarpışma `public/js/collision.js` (üçgen ızgarası).
- Draco çözücü varsayılan olarak jsDelivr'den (`three@0.128.0`) gelir; yerel için `ASCENT.dracoPath` değerini değiştirin.
- Spawn / site / bot noktaları `ASCENT` (map.js) ve `ECON.SITES` (weapons.js) içindedir; koordinatlar GLB'nin ham XZ koordinatlarıdır, Y otomatik hizalanır.
- Ayarlanan noktaları konsoldan doğrulamak için: `MapGen.spawn('A',0)`, `MapGen.botSpots()`, `MapGen.offY`.
