using System;
using System.IO;
using System.Runtime.InteropServices;

// Only the per-user Setup location is eligible. Never descend into junctions.
class Cleanup {
    [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)]
    struct Entry {
        public uint flags;
        public System.Runtime.InteropServices.ComTypes.FILETIME created, accessed, written;
        public uint high, low, reserved1, reserved2;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst=260)] public string name;
        [MarshalAs(UnmanagedType.ByValTStr, SizeConst=14)] public string alt;
    }
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern IntPtr FindFirstFile(string path, out Entry entry);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern bool FindNextFile(IntPtr handle, out Entry entry);
    [DllImport("kernel32.dll")] static extern bool FindClose(IntPtr handle);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern bool DeleteFile(string path);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern bool RemoveDirectory(string path);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    static extern uint GetFileAttributes(string path);

    static void Clean(string path, bool install) {
        Entry e;
        var h=FindFirstFile(path+@"\*",out e);
        if(h==new IntPtr(-1)){
            if(Marshal.GetLastWin32Error()==2)return;
            throw new IOException(path);
        }
        try {
            do {
                if(e.name=="." || e.name=="..")continue;
                if(install && (String.Equals(e.name,"Uninstall.exe",StringComparison.OrdinalIgnoreCase)
                    || e.name==".aigen-setup"))continue;
                string item=path+@"\"+e.name;
                bool dir=(e.flags&16)!=0;
                if(dir && (e.flags&1024)==0)Clean(item,false);
                if(!(dir?RemoveDirectory(item):DeleteFile(item)))throw new IOException(item);
            }while(FindNextFile(h,out e));
            if(Marshal.GetLastWin32Error()!=18)throw new IOException(path);
        } finally {FindClose(h);}
    }
    static bool Folder(string path) {
        uint attrs=GetFileAttributes(path);
        if(attrs==uint.MaxValue){
            int code=Marshal.GetLastWin32Error();
            if(code==2 || code==3)return false;
            throw new IOException(path);
        }
        if((attrs&1040)!=16)throw new IOException(path);
        return true;
    }
    static int Main(string[] args) {
        try {
            string local=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
            if(local.Length<3 || local[1]!=':')return 2;
            string app=Path.Combine(local,"Programs","AIGEN Studio");
            if(args.Length!=1 || !String.Equals(args[0],app,StringComparison.OrdinalIgnoreCase)
                || !Folder(Path.GetDirectoryName(app)) || !Folder(app)
                || File.ReadAllText(Path.Combine(app,".aigen-setup"))!="AIGEN-Setup-v1")return 2;
            string profile=Path.Combine(local,"AIGEN Studio");
            if(Folder(profile)){
                string web=@"\\?\"+profile+@"\WebView2";
                if(Folder(web)){
                    Clean(web,false);
                    if(!RemoveDirectory(web))throw new IOException(web);
                }
                RemoveDirectory(profile); // Keep unrelated files.
            }
            Clean(@"\\?\"+app,true);
            return 0;
        } catch(Exception ex){
            Console.Error.WriteLine(ex.Message);
            try {
                File.WriteAllText(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"blocked.txt"),
                    ex.Message,System.Text.Encoding.Unicode);
            } catch(IOException) {}
            return 1;
        }
    }
}
