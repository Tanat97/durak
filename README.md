# 🃏 Durak

Klassik **atmalı durak** kart oyunu (36 kart) — brauzerdə, quraşdırma tələb etmir.

## Xüsusiyyətlər

- **Botlara qarşı** — 3 çətinlik səviyyəsi:
  - **Asan** — təsadüfi oynayır
  - **Orta** — ən ucuz kartlarla hücum və müdafiə edir, kozları qoruyur
  - **Çətin** — açıq kartları yadda saxlayır və hər gedişdən əvvəl yüzlərlə oyunu simulyasiya edir (Monte-Karlo axtarışı)
- **Onlayn** — otaq yarat, 5 simvollu kodu və ya linki dostlarına göndər. Boş yerləri botlarla doldurmaq olar. Oyunçu çıxsa, yerini bot tutur.
- **Tək** rejim (2–6 oyunçu, hər kəs özü üçün) və **Komanda** rejimi (2×2 və ya 3×3, komanda yoldaşları çarpaz oturur)
- Mobil və kompüter üçün uyğun interfeys

## Necə oynamalı

Oyun GitHub Pages-də açıqdır. Lokal işə salmaq üçün:

```bash
python -m http.server 8000
# sonra http://localhost:8000 aç
```

## Texniki

- Saf HTML/CSS/JavaScript, heç bir quraşdırma yoxdur
- Onlayn bağlantı [PeerJS](https://peerjs.com/) (WebRTC) ilə: otağı yaradanın brauzeri oyunun "host"udur, ayrıca server lazım deyil
- `js/engine.js` — oyun qaydaları, `js/bot.js` — botlar, `js/net.js` — şəbəkə, `js/app.js` — interfeys
