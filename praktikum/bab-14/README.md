# Bab 14 — Fan/alarm ESP32
Windows .NET 8 SDK. Latih model Bab 13 terlebih dahulu, lalu salin TemperatureModel.zip ke folder ini atau pilih melalui tombol Muat model ZIP. Dari folder Bab 14:

```powershell
dotnet run --project GudangMonitorApp.csproj
```
Upload esp32/esp32.ino memakai Arduino-ESP32 core 3.x, board ESP32 klasik contoh GPIO25 PWM dan GPIO26 alarm. Gunakan driver fan sesuai spesifikasi, supply dan ground bersama; jangan hubungkan fan langsung ke GPIO. Firmware mengirim suhu sintetis 29.5/40.5 bergantian. Tutup Serial Monitor sebelum Connect 9600. Manual: FAN_ON, FAN_OFF, PWM:0–255. Otomatis: Danger → ALARM (fan penuh dan buzzer), Normal → FAN_OFF (keduanya mati). Pergantian mode mengirim OFF, tombol manual dinonaktifkan saat otomatis. ACK menunjukkan firmware menerima perintah, bukan bukti gerak fan. Simulasi hanya log SIM TX. Uji PWM 0,128,200,255, invalid 256, disconnect dan perpindahan mode. Firmware ini latihan, bukan kontrol keselamatan; cabut koneksi tidak menjamin perintah OFF sampai. Catat hasil fisik sebenarnya dan gunakan pemutus daya independen.
