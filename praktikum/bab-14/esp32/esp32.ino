// Arduino-ESP32 core 3.x; suhu sintetis, bukan sensor nyata.
// Fan melalui driver MOSFET yang sesuai, common ground, supply eksternal;
// jangan hubungkan motor langsung ke GPIO. Pin contoh ESP32 klasik.
const int fanPin=25, alarmPin=26;
String cmd;
bool overflow=false;
unsigned long lastSample=0;
bool danger=false;
void fan(int pwm){ledcWrite(fanPin,pwm);}
void handle(String s){
  s.trim();
  if(s=="FAN_ON"){noTone(alarmPin);fan(255);}
  else if(s=="FAN_OFF"){noTone(alarmPin);fan(0);}
  else if(s=="ALARM"){fan(255);tone(alarmPin,1000);}
  else if(s.startsWith("PWM:")){
    String n=s.substring(4);
    if(n.length()==0||n.length()>3){Serial.println("ERR:PWM");return;}
    for(unsigned i=0;i<n.length();i++)if(n[i]<'0'||n[i]>'9'){Serial.println("ERR:PWM");return;}
    int v=n.toInt();if(v>255){Serial.println("ERR:PWM");return;}
    noTone(alarmPin);fan(v);
  }else{Serial.println("ERR:COMMAND");return;}
  Serial.println("ACK:"+s);
}
void setup(){
  Serial.begin(9600);
  pinMode(alarmPin,OUTPUT);
  if(!ledcAttach(fanPin,25000,8)){Serial.println("ERR:LEDC");while(true)delay(1000);}
  fan(0);
}
void loop(){
  while(Serial.available()){
    char c=Serial.read();
    if(c=='\n'){if(!overflow)handle(cmd);else Serial.println("ERR:OVERFLOW");cmd="";overflow=false;}
    else if(!overflow){if(cmd.length()<64)cmd+=c;else{cmd="";overflow=true;}}
  }
  if(millis()-lastSample>=2000){lastSample=millis();danger=!danger;Serial.println(danger?"Suhu: 40.5":"Suhu: 29.5");}
}
