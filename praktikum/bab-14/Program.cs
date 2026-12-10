using System.Globalization;
using System.IO.Ports;
using Microsoft.ML;

internal static class Program
{
    [STAThread] static void Main()
    {
        ApplicationConfiguration.Initialize();
        Application.Run(new MonitorForm());
    }
}
sealed class MonitorForm : Form
{
    readonly ComboBox ports = new() { DropDownStyle=ComboBoxStyle.DropDownList, Width=100 };
    readonly Button connect = new() { Text="Connect", AutoSize=true };
    readonly Button refresh = new() { Text="Refresh COM", AutoSize=true };
    readonly Button load = new() { Text="Muat model ZIP", AutoSize=true };
    readonly Button simulate = new() { Text="Simulasi", AutoSize=true };
    readonly Button logging = new() { Text="Start Logging", AutoSize=true };
    readonly NumericUpDown sample = new() { Minimum=-50, Maximum=150, DecimalPlaces=2, Value=38.5m };
    readonly Label lblKlasifikasi = new() { Text="Klasifikasi: --", AutoSize=true };
    readonly Label lblMode = new() { Text="Manual", AutoSize=true };
    readonly Label status = new() { Text="Terputus", AutoSize=true };
    readonly CheckBox chkOtomatis = new() { Text="Otomatis", AutoSize=true };
    readonly Button btnManualOn = new() { Text="Fan ON", AutoSize=true };
    readonly Button btnManualOff = new() { Text="Fan OFF", AutoSize=true };
    readonly TrackBar trackPWM = new() { Minimum=0, Maximum=255, TickFrequency=32, Width=200 };
    readonly TextBox log = new() { Dock=DockStyle.Fill, Multiline=true, ReadOnly=true, ScrollBars=ScrollBars.Vertical };
    readonly System.Windows.Forms.Timer poll = new() { Interval=100 };
    SerialPort? serial;
    PredictionEngine<TemperatureData,TemperaturePrediction>? predictor;
    string pending="", lastCommand="";
    string? csv;
    bool discardLine;
    bool simulation;
#if BAB14
    const bool Actuators=true;
#else
    const bool Actuators=false;
#endif
    public MonitorForm()
    {
        Text=Actuators ? "GudangMonitorApp - Bab 14" : "GudangMonitorApp - Bab 13";
        Width=860; Height=550;
        var top=new FlowLayoutPanel { Dock=DockStyle.Top, AutoSize=true, WrapContents=true, Padding=new Padding(12) };
        top.Controls.AddRange(new Control[]{ports,refresh,connect,load,sample,simulate,logging,lblKlasifikasi,status});
        if(Actuators) top.Controls.AddRange(new Control[]{chkOtomatis,lblMode,btnManualOn,btnManualOff,trackPWM});
        Controls.Add(log); Controls.Add(top);
        refresh.Click+=(_,_)=>RefreshPorts(); connect.Click+=(_,_)=>Connect();
        load.Click+=(_,_)=> { using var d=new OpenFileDialog { Filter="ML.NET model (*.zip)|*.zip" }; if(d.ShowDialog(this)==DialogResult.OK) LoadModel(d.FileName); };
        simulate.Click+=(_,_)=> { Disconnect(); simulation=true; Receive("Suhu: "+sample.Value.ToString(CultureInfo.InvariantCulture)); UpdateControls(); };
        logging.Click+=(_,_)=>ToggleLogging();
        chkOtomatis.CheckedChanged+=(_,_)=> { Send("FAN_OFF"); lastCommand=""; UpdateControls(); };
        btnManualOn.Click+=(_,_)=> { if(!chkOtomatis.Checked) Send("FAN_ON"); };
        btnManualOff.Click+=(_,_)=> { if(!chkOtomatis.Checked) Send("FAN_OFF"); };
        trackPWM.Scroll+=(_,_)=> { if(!chkOtomatis.Checked) Send($"PWM:{trackPWM.Value}"); };
        poll.Tick+=(_,_)=>ReadSerial();
        Load+=(_,_)=> { RefreshPorts(); var path=Path.Combine(AppContext.BaseDirectory,"TemperatureModel.zip"); if(File.Exists(path)) LoadModel(path); poll.Start(); UpdateControls(); };
        FormClosing+=(_,_)=> { poll.Stop(); Disconnect(); predictor?.Dispose(); poll.Dispose(); };
    }
    void UpdateControls()
    {
        bool active=serial?.IsOpen==true || simulation;
        lblMode.Text=chkOtomatis.Checked?"Otomatis":"Manual";
        btnManualOn.Enabled=btnManualOff.Enabled=trackPWM.Enabled=active&&!chkOtomatis.Checked;
        chkOtomatis.Enabled=active&&predictor!=null;
        refresh.Enabled=ports.Enabled=serial==null;
        connect.Text=serial==null?"Connect":"Disconnect";
    }
    void Append(string text)
    {
        log.AppendText(text+Environment.NewLine);
        if(log.TextLength>60000) log.Text=log.Text[^30000..];
    }
    void RefreshPorts()
    {
        if(serial!=null)return;
        try { ports.Items.Clear(); ports.Items.AddRange(SerialPort.GetPortNames().OrderBy(x=>x).ToArray()); if(ports.Items.Count>0)ports.SelectedIndex=0; }
        catch(Exception ex){status.Text=ex.Message;}
    }
    void LoadModel(string path)
    {
        try
        {
            var ctx=new MLContext(); var model=ctx.Model.Load(path,out _);
            var candidate=ctx.Model.CreatePredictionEngine<TemperatureData,TemperaturePrediction>(model);
            try { if(candidate.Predict(new TemperatureData{Temperature=30}).Prediction is not ("Normal" or "Danger")) throw new InvalidDataException("Label model salah."); }
            catch { candidate.Dispose(); throw; }
            predictor?.Dispose(); predictor=candidate; lastCommand=""; lblKlasifikasi.Text="Model siap"; UpdateControls();
        }catch(Exception ex){status.Text="Model gagal: "+ex.Message;}
    }
    void Connect()
    {
        if(serial!=null){Disconnect();return;}
        if(ports.SelectedItem is not string port){status.Text="Pilih COM";return;}
        simulation=false; pending=""; discardLine=false; lastCommand="";
        try { serial=new SerialPort(port,9600){NewLine="\n",WriteTimeout=500,ReadTimeout=500}; serial.Open(); status.Text="Serial "+port; }
        catch(Exception ex){Disconnect();status.Text=ex.Message;}
        UpdateControls();
    }
    void Disconnect()
    {
        if(serial!=null)
        {
            try { if(Actuators&&serial.IsOpen)serial.WriteLine("FAN_OFF"); }catch(Exception ex){Append("OFF gagal: "+ex.Message);}
            try { serial.Dispose(); }catch(Exception ex){Append(ex.Message);}
        }
        serial=null; simulation=false; pending=""; discardLine=false; lastCommand=""; status.Text="Terputus"; lblKlasifikasi.Text="Klasifikasi: --"; UpdateControls();
    }
    void ReadSerial()
    {
        if(serial==null)return;
        try
        {
            foreach(char ch in serial.ReadExisting())
            {
                if(ch=='\n'){if(!discardLine)Receive(pending.Trim());pending="";discardLine=false;}
                else if(!discardLine){if(pending.Length<512)pending+=ch;else{pending="";discardLine=true;}}
            }
        }catch(Exception ex){Disconnect();status.Text="Serial gagal: "+ex.Message;}
    }
    void Receive(string line)
    {
        if(line.StartsWith("ACK:")||line.StartsWith("ERR:")){Append(line);return;}
        if(!line.StartsWith("Suhu:",StringComparison.OrdinalIgnoreCase)||
            !float.TryParse(line[5..].Trim(),NumberStyles.Float,CultureInfo.InvariantCulture,out float temp)||
            !float.IsFinite(temp)||temp < -50||temp >150){Append("Data invalid: "+line);return;}
        if(predictor==null){lblKlasifikasi.Text=$"{temp} °C | model belum dimuat";return;}
        string label;
        try { label=predictor.Predict(new TemperatureData{Temperature=temp}).Prediction; }
        catch(Exception ex){status.Text="Prediksi gagal: "+ex.Message;return;}
        if(label is not ("Normal" or "Danger")){status.Text="Label tidak dikenal";return;}
        lblKlasifikasi.Text=$"{temp} °C | {label}"; lblKlasifikasi.ForeColor=label=="Danger"?Color.Firebrick:Color.ForestGreen;
        string row=$"{DateTimeOffset.Now:O},{temp.ToString(CultureInfo.InvariantCulture)},{label},{(simulation?"simulasi":"serial")}";
        Append(row);
        if(csv!=null)try{File.AppendAllText(csv,row+Environment.NewLine);}catch(Exception ex){csv=null;logging.Text="Start Logging";status.Text=ex.Message;}
        if(Actuators&&chkOtomatis.Checked)Send(label=="Danger"?"ALARM":"FAN_OFF");
    }
    void Send(string cmd)
    {
        if(!Actuators)return;
        try
        {
            if(simulation){Append("SIM TX "+cmd);return;}
            if(serial?.IsOpen!=true){status.Text="Hubungkan COM atau simulasi";return;}
            serial.WriteLine(cmd); lastCommand=cmd; Append("TX "+cmd+" (menunggu ACK)");
        }catch(Exception ex){Disconnect();status.Text="Kirim gagal: "+ex.Message;}
    }
    void ToggleLogging()
    {
        if(csv!=null){csv=null;logging.Text="Start Logging";return;}
        using var d=new SaveFileDialog{Filter="CSV (*.csv)|*.csv",FileName="prediksi.csv"};
        if(d.ShowDialog(this)!=DialogResult.OK)return;
        try{File.WriteAllText(d.FileName,"timestamp,temperature,label,source"+Environment.NewLine);csv=d.FileName;logging.Text="Stop Logging";}catch(Exception ex){status.Text=ex.Message;}
    }
}
