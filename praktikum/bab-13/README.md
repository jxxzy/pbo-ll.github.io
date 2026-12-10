# Bab 13 — ML.NET
Dataset asli dari pengguna: 200 baris (103 Normal, 97 Danger). Gunakan .NET 8 SDK (konsisten dengan Bab 12), Microsoft.ML 4.0.1. Dari folder ini:

```powershell
dotnet run --project MonitorLatih.csproj -- temperature_data.csv Gui/TemperatureModel.zip
dotnet run --project Gui/GudangMonitorApp.csproj
```
Trainer menggunakan SDCA Maximum Entropy, normalisasi, holdout 20% seed 42, mencetak metrik aktual, kemudian fit semua data dan menyimpan model. Prediksi GUI Windows menerima Suhu: angka (9600 baud) atau input simulasi. Gunakan sketch pengirim Bab 12. File ZIP dibuat lokal, bukan diklaim sudah dilatih di server. Uji nilai 25.5 dan 44, input invalid, model hilang, CSV, COM sibuk. Catat metrik dan screenshot aktual. Dataset tidak membuktikan ambang keselamatan gudang; label Danger = Bahaya. Linux hanya trainer; browser tidak menjalankan WinForms.
