# Oasiz Game Studio — Geliştirme Kuralları

Bu dosya asla görmezden gelinmez. Aşağıdaki kuralların **tamamına** uyulması zorunludur.

---

## Kalite Standardı
- Oyun App Store kalitesinde olmalı — eğlenceli ve cilalanmış
- Her etkileşim tatmin edici hissettirmeli ("juice")
- Zorluk varsa kademeli artmalı veya yüksek tekrar değeri olmalı

---

## Proje Yapısı Kuralları
- Tüm oyun kodu `src/` dizininde olmalı
- `src/main.ts` giriş noktasıdır
- **Tüm CSS `index.html` içinde `<style>` tagları içinde** olmalı (harici CSS dosyası kullanılmaz)
- **`index.html` içinde JavaScript bulunmaz** (sadece `<script type="module">` module referansı olabilir)

---

## Platform Gereksinimleri

### Responsive Tasarım
- `window.innerWidth × window.innerHeight` — tam viewport doldurulmalı
- Hem mobil (touch) hem masaüstü (klavye/fare) çalışmalı
- Resize event'leri yönetilmeli
- Mobil kontroller masaüstünde gizlenmeli
```typescript
const isMobile = window.matchMedia('(pointer: coarse)').matches;
```

### Safe Area
- **Masaüstü**: Üstten minimum `45px`
- **Mobil**: Üstten minimum `120px`

### Zorunlu Settings Modal
Her oyunda dişli ikonu ile açılan ayarlar modalı olmalı:
1. **Music** 🎵 — Arka plan müziği açık/kapalı
2. **FX** 🔊 — Ses efektleri açık/kapalı
3. **Haptics** 📳 — Titreşim açık/kapalı
Ayarlar `localStorage`'da saklanmalı.

### Skor Gönderimi
Game over'da `window.submitScore(score)` çağrılmalı:
```typescript
private submitFinalScore(): void {
  if (typeof (window as any).submitScore === "function") {
    (window as any).submitScore(this.score);
  }
}
```
**Yüksek skoru yerel olarak saklama** — platform leaderboard'u yönetir.

### Haptic Feedback
Tatmin edici game feel için haptic tetiklenmeli:
```typescript
// Tipler: "light", "medium", "heavy", "success", "error"
if (typeof (window as any).triggerHaptic === "function") {
  (window as any).triggerHaptic("medium");
}
```
| Tip | Kullanım |
|-----|---------|
| `light` | UI taps, buton basışları |
| `medium` | Item toplama, normal çarpışmalar |
| `heavy` | Patlama, büyük çarpışmalar |
| `success` | Level tamamlama, başarı |
| `error` | Hasar, game over |

---

## Yaygın Hatalar

❌ **Yapılmaz**: `Math.random()` render/update döngüsünde kullanmak (flickering yapar)
❌ **Yapılmaz**: Emoji kullanmak (platformlar arası tutarsız)
❌ **Yapılmaz**: Yüksek skoru yerel saklamak
❌ **Yapılmaz**: `index.html` içine JavaScript yazmak
❌ **Yapılmaz**: Window resize'ı handle etmemek

✅ **Yapılır**: Random değerleri obje oluşturulurken önceden hesapla
✅ **Yapılır**: Emoji yerine icon kütüphanesi kullan
✅ **Yapılır**: Game over'da `window.submitScore()` çağır
✅ **Yapılır**: Tüm oyun mantığı için TypeScript kullan
✅ **Yapılır**: Hem mobil hem masaüstünde test et
