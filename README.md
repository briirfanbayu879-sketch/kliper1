# AI-CLIP Smart Scan — GitHub Pages (v14)

Browser-only project. Tidak membutuhkan server atau API berbayar.

## Perbaikan pada v14
- Sampling visual dibuat lebih rapat (sekitar 1–4 detik sesuai durasi video) agar kejadian singkat lebih kecil kemungkinannya terlewat.
- Normalisasi audio memakai persentil agar satu puncak audio ekstrem tidak mendominasi seluruh skala.
- Label Jumpscare dibuat lebih ketat: harus ada gabungan bukti lonjakan audio, perubahan visual/aktivitas, dan intensitas kejadian.
- Kandidat berdasar bukti lemah disaring dan hasil dibatasi maksimal dua kandidat per kategori agar daftar tidak dipenuhi label yang sama.
- Durasi klip memakai jendela konteks yang lebih terukur di sekitar timestamp, bukan memperluas klip hingga puluhan detik tanpa batas konteks yang jelas. Maksimal 120 detik.
- Deteksi facecam memeriksa konsistensi sudut frame di beberapa titik waktu; tetap heuristik warna kulit, bukan face detector AI.
- Export menunggu pemutaran video benar-benar berjalan, menunggu event `stop` MediaRecorder dengan urutan aman, dan membersihkan track audio/video setelah proses selesai.
- MIME WebM/VP9 atau WebM/VP8 dipilih berdasarkan dukungan browser. File tidak diberi ekstensi MP4 palsu.

## Cara kerja dan batas kemampuan
- Smart Scan saat ini adalah analisis heuristik di browser: energi audio, lonjakan audio, perubahan frame, gerakan visual, dan konteks waktu.
- Project ini BELUM memiliki model multimodal yang memahami objek/monster/ekspresi wajah, dan BELUM memakai speech-to-text/Whisper. Karena itu, kategori seperti Jumpscare adalah kandidat berbasis sinyal, bukan jaminan bahwa adegan benar-benar jumpscare.
- Facecam belum dikenali dengan model deteksi wajah. Hasil pemisahan facecam dapat gagal pada layout atau pencahayaan tertentu.
- Export menggunakan canvas + MediaRecorder. Kompatibilitas dan kualitas akhir bergantung pada browser, codec, dan kemampuan perangkat.
- Output adalah WebM. MP4 membutuhkan encoder/muxer tambahan atau proses backend.

## Cara pakai
1. Upload seluruh file ZIP ke repository GitHub.
2. Aktifkan GitHub Pages dari branch `main` / root.
3. Buka halaman Pages dan upload video.
4. Klik **Mulai Smart Scan**.
5. Pilih kandidat, lalu klik **Buat Klip**.
6. Tunggu proses export selesai dan klik **Download Klip**.

## File utama
- `index.html` — struktur UI.
- `style.css` — tampilan dan layout.
- `app.js` — Smart Scan, ranking, adaptive framing, preview, dan export.
- `.nojekyll` — kompatibilitas GitHub Pages.
