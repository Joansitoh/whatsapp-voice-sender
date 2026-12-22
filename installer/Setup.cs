using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Reflection;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;
using Microsoft.Win32;

namespace VoiceSender
{
    /// <summary>
    /// Installs the extension for the current user, with no administrator rights.
    /// WhatsApp Desktop is WhatsApp Web inside WebView2. WebView2 remembers the extensions
    /// added to a profile, so registering ours once in WhatsApp's profile is enough: it then
    /// loads however WhatsApp is started. WhatsApp's own files are not modified.
    /// </summary>
    sealed class Setup
    {
        const string PackageFamily = "5319275A.WhatsAppDesktop_cv1g1gvanyjgm";
        const string UninstallKey = @"Software\Microsoft\Windows\CurrentVersion\Uninstall\WhatsAppVoiceSender";

        static readonly string LocalAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
        static readonly string PackageDir = Path.Combine(LocalAppData, "Packages", PackageFamily);

        // Tests point the installer at a throwaway folder instead of the real WhatsApp profile.
        static readonly string TestDir = Environment.GetEnvironmentVariable("VOICE_SENDER_TEST_DIR");
        static readonly bool Testing = !string.IsNullOrEmpty(TestDir);

        static readonly string UserData = Testing ? Path.Combine(TestDir, "profile") : Path.Combine(PackageDir, "LocalCache");
        static readonly string Root = Testing ? Path.Combine(TestDir, "app") : Path.Combine(LocalAppData, "WhatsAppVoiceSender");
        static readonly string RegistryKey = Testing ? UninstallKey + ".Test" : UninstallKey;
        static readonly string ExtensionDir = Path.Combine(Root, "extension");
        static readonly string InstalledSetup = Path.Combine(Root, "VoiceSenderSetup.exe");

        readonly Action<string> log;

        public Setup(Action<string> log) => this.log = log;

        public static string Version => Assembly.GetExecutingAssembly().GetName().Version.ToString(3);

        public static string InstalledVersion
        {
            get
            {
                using (var key = Registry.CurrentUser.OpenSubKey(RegistryKey)) return key?.GetValue("DisplayVersion") as string;
            }
        }

        public static bool WhatsAppRunning => WhatsAppProcesses().Length > 0;

        public async Task Install()
        {
            if (!Directory.Exists(Path.Combine(UserData, "EBWebView")) && !Testing)
            {
                throw new InvalidOperationException(Directory.Exists(PackageDir)
                    ? Text.Of("Open WhatsApp once, then run this installer again.", "Abre WhatsApp una vez y vuelve a ejecutar este instalador.")
                    : Text.Of("WhatsApp Desktop is not installed. Get it from the Microsoft Store.", "WhatsApp de escritorio no está instalado. Instálalo desde Microsoft Store."));
            }

            await WithWhatsAppClosed(async () =>
            {
                log(Text.Of("Copying the extension...", "Copiando la extensión..."));
                CopyExtension();
                log(Text.Of("Adding it to WhatsApp...", "Añadiéndola a WhatsApp..."));
                var id = await WithProfile(async profile =>
                {
                    // Adding the same folder again reloads it and keeps the user's library.
                    var added = await profile.AddBrowserExtensionAsync(ExtensionDir);
                    if (!added.IsEnabled) await added.EnableAsync(true);
                    return added.Id;
                });
                RegisterUninstaller(id);
            });
            log(Text.Of($"Voice Sender {Version} installed.", $"Voice Sender {Version} instalado."));
        }

        public async Task Uninstall()
        {
            string id;
            using (var key = Registry.CurrentUser.OpenSubKey(RegistryKey)) id = key?.GetValue("ExtensionId") as string;

            // Without a profile (WhatsApp uninstalled or reset) there is nothing to remove from it.
            if (id != null && Directory.Exists(Path.Combine(UserData, "EBWebView")))
            {
                await WithWhatsAppClosed(async () =>
                {
                    log(Text.Of("Removing it from WhatsApp...", "Quitándola de WhatsApp..."));
                    await WithProfile(async profile =>
                    {
                        var extensions = await profile.GetBrowserExtensionsAsync();
                        var ours = extensions.FirstOrDefault(e => e.Id == id);
                        if (ours != null) await ours.RemoveAsync();
                        extensions = await profile.GetBrowserExtensionsAsync();
                        if (extensions.Any(e => e.Id == id))
                        {
                            throw new InvalidOperationException(Text.Of("WhatsApp did not let go of the extension. Try again.", "WhatsApp no ha soltado la extensión. Inténtalo de nuevo."));
                        }
                        return true;
                    });
                });
            }

            DeleteDirectory(ExtensionDir);
            Registry.CurrentUser.DeleteSubKeyTree(RegistryKey, throwOnMissingSubKey: false);
            DeleteRootAfterExit();
            log(Text.Of("Voice Sender removed.", "Voice Sender desinstalado."));
        }

        // ---- WhatsApp ----

        static Process[] WhatsAppProcesses()
        {
            if (Testing) return new Process[0];
            var session = Process.GetCurrentProcess().SessionId;
            return Process.GetProcessesByName("WhatsApp.Root").Where(p => p.SessionId == session).ToArray();
        }

        async Task WithWhatsAppClosed(Func<Task> action)
        {
            var running = WhatsAppProcesses();
            if (running.Length > 0) log(Text.Of("Closing WhatsApp...", "Cerrando WhatsApp..."));
            foreach (var process in running)
            {
                try { process.Kill(); }
                catch (InvalidOperationException) { } // already gone
            }
            try
            {
                await WaitForProfile();
                await action();
            }
            finally
            {
                if (running.Length > 0)
                {
                    log(Text.Of("Opening WhatsApp...", "Abriendo WhatsApp..."));
                    Process.Start("explorer.exe", $@"shell:AppsFolder\{PackageFamily}!App");
                }
            }
        }

        // WebView2 keeps this file locked for as long as its browser process uses the profile.
        static async Task WaitForProfile()
        {
            var lockFile = Path.Combine(UserData, "EBWebView", "lockfile");
            for (var i = 0; i < 60; i++)
            {
                try
                {
                    if (!File.Exists(lockFile)) return;
                    using (File.Open(lockFile, FileMode.Open, FileAccess.ReadWrite, FileShare.None)) return;
                }
                catch (FileNotFoundException) { return; }
                catch (Exception ex) when (ex is IOException || ex is UnauthorizedAccessException) { }
                await Task.Delay(250);
            }
            throw new TimeoutException(Text.Of("WhatsApp did not close. Close it from the notification area and try again.",
                "WhatsApp no se ha cerrado. Ciérralo desde el área de notificación e inténtalo de nuevo."));
        }

        // ---- WebView2 profile ----

        static async Task<T> WithProfile<T>(Func<CoreWebView2Profile, Task<T>> action)
        {
            var loaderDir = Path.Combine(Path.GetTempPath(), "VoiceSenderSetup-" + Version);
            Directory.CreateDirectory(loaderDir);
            var loader = Path.Combine(loaderDir, "WebView2Loader.dll");
            using (var source = Resource("WebView2Loader.dll"))
            using (var target = File.Create(loader)) source.CopyTo(target);
            CoreWebView2Environment.SetLoaderDllFolderPath(loaderDir);

            var options = new CoreWebView2EnvironmentOptions { AreBrowserExtensionsEnabled = true };
            var environment = await CoreWebView2Environment.CreateAsync(null, UserData, options);
            var exited = new TaskCompletionSource<bool>();
            environment.BrowserProcessExited += (_, __) => exited.TrySetResult(true);

            var messageOnlyWindow = new IntPtr(-3);
            var controller = await environment.CreateCoreWebView2ControllerAsync(messageOnlyWindow);
            try
            {
                return await action(controller.CoreWebView2.Profile);
            }
            finally
            {
                // The profile is only saved for good once the browser process has exited.
                controller.Close();
                await Task.WhenAny(exited.Task, Task.Delay(15000));
            }
        }

        // ---- Files and registry ----

        static Stream Resource(string name) => Assembly.GetExecutingAssembly().GetManifestResourceStream(name);

        static void CopyExtension()
        {
            var staging = Path.Combine(Root, "extension.new");
            DeleteDirectory(staging);
            Directory.CreateDirectory(staging);
            using (var zip = new ZipArchive(Resource("extension.zip"), ZipArchiveMode.Read)) zip.ExtractToDirectory(staging);
            // Tells the extension it must look for new versions itself.
            File.WriteAllText(Path.Combine(staging, "desktop.json"), "{}");
            DeleteDirectory(ExtensionDir);
            Directory.Move(staging, ExtensionDir);

            var self = Assembly.GetExecutingAssembly().Location;
            if (!string.Equals(self, InstalledSetup, StringComparison.OrdinalIgnoreCase)) File.Copy(self, InstalledSetup, true);
        }

        static void RegisterUninstaller(string extensionId)
        {
            using (var key = Registry.CurrentUser.CreateSubKey(RegistryKey))
            {
                key.SetValue("DisplayName", "WhatsApp Voice Sender");
                key.SetValue("DisplayVersion", Version);
                key.SetValue("Publisher", "Joansitoh");
                key.SetValue("DisplayIcon", InstalledSetup);
                key.SetValue("InstallLocation", Root);
                key.SetValue("URLInfoAbout", "https://github.com/Joansitoh/whatsapp-voice-sender");
                key.SetValue("UninstallString", $"\"{InstalledSetup}\" --uninstall");
                key.SetValue("QuietUninstallString", $"\"{InstalledSetup}\" --uninstall --silent");
                key.SetValue("NoModify", 1);
                key.SetValue("NoRepair", 1);
                key.SetValue("ExtensionId", extensionId);
            }
        }

        static void DeleteDirectory(string path)
        {
            if (Directory.Exists(path)) Directory.Delete(path, true);
        }

        // The uninstaller usually runs from Root, and a running .exe cannot delete itself.
        static void DeleteRootAfterExit()
        {
            if (!Directory.Exists(Root)) return;
            Process.Start(new ProcessStartInfo("cmd.exe", $"/d /c ping -n 3 127.0.0.1 >nul & del /q \"{InstalledSetup}\" & rmdir \"{Root}\"")
            {
                CreateNoWindow = true,
                UseShellExecute = false,
                WorkingDirectory = Path.GetTempPath(),
            });
        }
    }
}
