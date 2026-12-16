param([switch]$Relay)
$ErrorActionPreference = 'Stop'
Add-Type -ReferencedAssemblies System.Windows.Forms,System.Drawing,System.Web.Extensions -TypeDefinition @'
using System;
using System.Drawing;
using System.Windows.Forms;
using System.Runtime.InteropServices;
using System.Web.Script.Serialization;
using System.Threading;
public class Snapshot {
    public string key, name, time, goal;
    public string @event;
    public string[] tasks;
    public double progress,end;
    public int total,done;
}
public class DaylineGlance : Form {
    [DllImport("user32.dll")] static extern bool RegisterHotKey(IntPtr h,int id,uint mods,uint key);
    [DllImport("user32.dll")] static extern bool UnregisterHotKey(IntPtr h,int id);
    [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
    public static bool relay;
    string key;
    Snapshot day;
    protected override bool ShowWithoutActivation { get { return true; } }
    void Bind(string code){
        if(key==code)return;
        UnregisterHotKey(Handle,1);
        key=code;
        if(key=="Off"){ Hide();Console.WriteLine("off");return; }
        uint mods=0x4002u|(code.Contains("Shift")?4u:0u)|(code.Contains("Alt")?1u:0u);
        Console.WriteLine(RegisterHotKey(Handle,1,mods,code[code.Length-1])?"ready":"conflict");
    }
    protected override void WndProc(ref Message m){
        if(m.Msg==0x312){
            if(Visible)Hide();else{
                IntPtr active=GetForegroundWindow();
                Rectangle area=(active==IntPtr.Zero ? Screen.FromPoint(Cursor.Position) : Screen.FromHandle(active)).WorkingArea;
                if(relay){
                    Console.WriteLine("toggle "+(area.Left+area.Width/2)+" "+(area.Top+area.Height/2));
                    return;
                }
                int width=Math.Min(400,area.Width),height=Math.Min(430,area.Height);
                SetBounds(area.Left+(area.Width-width)/2,area.Top+(area.Height-height)/2,width,height);
                Show();
            }
        }
        base.WndProc(ref m);
    }
    protected override void OnPaint(PaintEventArgs e){
        var g=e.Graphics;
        var lime=Color.FromArgb(197,249,128);
        Action<string,int,float,Color> text=(s,y,size,c)=>{
            using(var font=new Font("Segoe UI",size,FontStyle.Regular))
                TextRenderer.DrawText(g,s,font,new Rectangle(24,y,350,32),c,TextFormatFlags.EndEllipsis|TextFormatFlags.NoPrefix|TextFormatFlags.SingleLine);
        };
        text("Dayline     /     "+DateTime.Now.ToString("ddd, MMM d"),18,14,lime);
        if(day==null){text("Open Dayline and sign in.",90,16,Color.White);return;}
        text("UP NEXT     "+day.time,78,10,lime);
        text(day.@event,105,18,Color.White);
        text("TASKS     "+day.done+" / "+day.total,162,11,lime);
        int i=0;
        foreach(string task in day.tasks)text("○   "+task,196+32*i++,12,Color.White);
        if(day.tasks.Length==0)text("No open tasks",196,12,Color.Silver);
        text(day.goal,310,13,Color.White);
        if(day.goal!=""){
            g.FillRectangle(Brushes.DimGray,24,348,350,6);
            using(var b=new SolidBrush(lime))g.FillRectangle(b,24,348,(int)(350*day.progress),6);
        }
        var left=day.end-DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        text(left>0?"Focus   "+TimeSpan.FromMilliseconds(left).ToString(@"hh\:mm\:ss"):"Click to dismiss",378,11,lime);
    }
    public DaylineGlance(){
        StartPosition=FormStartPosition.Manual;
        FormBorderStyle=FormBorderStyle.None;ShowInTaskbar=false;TopMost=true;DoubleBuffered=true;
        Size=new Size(400,430);BackColor=Color.FromArgb(22,24,26);
        Click+=(s,e)=>Hide();
        Bind("Mod+Shift+1");
        var clock=new System.Windows.Forms.Timer{Interval=1000};
        clock.Tick+=(s,e)=>{if(Visible)Invalidate();};clock.Start();
        var thread=new Thread(()=>{
            string line;
            while((line=Console.ReadLine())!=null){
                if(relay){
                    string code=line;
                    BeginInvoke(new Action(()=>Bind(code)));
                    continue;
                }
                Snapshot next=new JavaScriptSerializer().Deserialize<Snapshot>(line);
                BeginInvoke(new Action(()=>{day=next;if(day==null)Hide();else Bind(day.key);Invalidate();}));
            }
            BeginInvoke(new Action(()=>Application.Exit()));
        });
        thread.IsBackground=true;thread.Start();
    }
    public static void Run(){
        Console.InputEncoding=new System.Text.UTF8Encoding(false);
        using(var panel=new DaylineGlance()){Application.Run();}
    }
}
'@
[DaylineGlance]::relay=$Relay.IsPresent
[DaylineGlance]::Run()
