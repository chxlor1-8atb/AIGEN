using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Windows.Forms;
using System.Runtime.InteropServices;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

internal sealed class AigenWindow : Form
{
    const string Origin = "http://127.0.0.1:3000/";
    readonly WebView2 browser = new WebView2();
    bool choosing;
    readonly Label loading = new Label();
    [DllImport("user32.dll")]
    static extern bool SetProcessDPIAware();

    [STAThread]
    static int Main()
    {
        try {
            SetProcessDPIAware();
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            using (var app = new AigenWindow()) Application.Run(app);
            return Environment.ExitCode;
        } catch { return 20; }
    }

    AigenWindow()
    {
        Text = "AIGEN Studio";
        Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor = Color.FromArgb(16,19,22);
        ForeColor = Color.White;
        StartPosition = FormStartPosition.CenterScreen;
        var area = Screen.PrimaryScreen.WorkingArea;
        Size = new Size(Math.Min(area.Width,1480),Math.Min(area.Height,940));
        MinimumSize = new Size(640,480);
        browser.Dock = DockStyle.Fill;
        browser.DefaultBackgroundColor = BackColor;
        Controls.Add(browser);
        loading.Text = "AIGEN Studio  ·  กำลังเปิดพื้นที่ทำงาน";
        loading.TextAlign = ContentAlignment.MiddleCenter;
        loading.Dock = DockStyle.Fill;
        Controls.Add(loading);
        loading.BringToFront();
    }

    static bool Local(string address)
    {
        Uri uri;
        return Uri.TryCreate(address,UriKind.Absolute,out uri) &&
            uri.Scheme == "http" && uri.Host == "127.0.0.1" && uri.Port == 3000 &&
            string.IsNullOrEmpty(uri.UserInfo);
    }

    static void External(string address)
    {
        Uri uri;
        if (!Uri.TryCreate(address,UriKind.Absolute,out uri) || uri.Scheme != "https") return;
        try { Process.Start(new ProcessStartInfo(uri.AbsoluteUri) { UseShellExecute = true }); }
        catch { MessageBox.Show("เปิดลิงก์ภายนอกไม่ได้","AIGEN Studio"); }
    }

    protected override async void OnShown(EventArgs e)
    {
        base.OnShown(e);
        try {
            var profile = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                                       "AIGEN Studio","WebView2");
            var env = await CoreWebView2Environment.CreateAsync(null,profile);
            if(IsDisposed)return;
            await browser.EnsureCoreWebView2Async(env);
            if(IsDisposed)return;
            var web = browser.CoreWebView2;
            web.Settings.IsStatusBarEnabled = false;
            web.Settings.AreHostObjectsAllowed = false;
            web.Settings.IsWebMessageEnabled = true;
            web.WebMessageReceived += (s,args) => {
                if (Local(args.Source) && Local(web.Source) && args.WebMessageAsJson == "\"restart-after-update\"") {
                    BeginInvoke(new Action(Close));
                    return;
                }
                if (choosing || args.Source != Origin + "library.html" ||
                    args.WebMessageAsJson != "\"choose-tela-folder\"") return;
                choosing = true;
                BeginInvoke(new Action(() => {
                    try {
                        if (IsDisposed || web.Source != Origin + "library.html") return;
                        using (var dialog = new FolderBrowserDialog()) {
                            dialog.Description = "เลือกโฟลเดอร์ models ที่มี diffusion_models อยู่ภายใน";
                            dialog.ShowNewFolderButton = false;
                            if (dialog.ShowDialog(this) == DialogResult.OK && !IsDisposed &&
                                web.Source == Origin + "library.html")
                                web.PostWebMessageAsString(dialog.SelectedPath);
                        }
                    } finally { choosing = false; }
                }));
            };
            web.NavigationStarting += (s,args) => {
                if(Local(args.Uri))return;
                args.Cancel = true;
                if(args.IsUserInitiated)External(args.Uri);
            };
            web.NewWindowRequested += (s,args) => {
                args.Handled = true;
                if(!args.IsUserInitiated)return;
                if(Local(args.Uri))web.Navigate(args.Uri);
                else External(args.Uri);
            };
            web.NavigationCompleted += (s,args) => {
                loading.Visible = false;
                browser.Focus();
            };
            web.ProcessFailed += (s,args) => {
                if(args.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited)
                    MessageBox.Show("WebView2 หยุดทำงาน กรุณาปิดแล้วเปิด AIGEN ใหม่","AIGEN Studio");
            };
            web.Navigate(Origin);
        } catch {
            if(IsDisposed)return;
            Environment.ExitCode = 20;
            Close();
        }
    }
}
