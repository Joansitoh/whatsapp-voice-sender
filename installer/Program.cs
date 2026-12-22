using System;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace VoiceSender
{
    static class Program
    {
        // VoiceSenderSetup.exe [--uninstall] [--silent]
        [STAThread]
        static int Main(string[] args)
        {
            AppDomain.CurrentDomain.AssemblyResolve += (_, e) => LoadEmbedded(new AssemblyName(e.Name).Name + ".dll");
            bool Has(string flag) => args.Contains(flag, StringComparer.OrdinalIgnoreCase);
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);

            if (!Has("--silent"))
            {
                var form = new SetupForm(Has("--uninstall"));
                Application.Run(form);
                return form.ExitCode;
            }
            return RunSilent(Has("--uninstall"));
        }

        static int RunSilent(bool uninstall)
        {
            // A GUI .exe has no console; this output is only seen when a script captures it.
            var output = new StreamWriter(Console.OpenStandardOutput(), ConsoleEncoding()) { AutoFlush = true };
            var code = 1;
            // WebView2 needs a message loop on this thread.
            var context = new WindowsFormsSynchronizationContext();
            System.Threading.SynchronizationContext.SetSynchronizationContext(context);
            context.Post(async _ =>
            {
                try
                {
                    var setup = new Setup(output.WriteLine);
                    await (uninstall ? setup.Uninstall() : setup.Install());
                    code = 0;
                }
                catch (Exception ex)
                {
                    output.WriteLine("ERROR: " + ex.Message);
                }
                Application.ExitThread();
            }, null);
            Application.Run();
            return code;
        }

        [DllImport("kernel32.dll")] static extern bool AttachConsole(int processId);
        [DllImport("kernel32.dll")] static extern bool FreeConsole();
        [DllImport("kernel32.dll")] static extern uint GetConsoleOutputCP();

        // The encoding the calling script reads with, so accents come out right.
        static Encoding ConsoleEncoding()
        {
            const int parentProcess = -1;
            uint codePage = 0;
            if (AttachConsole(parentProcess))
            {
                codePage = GetConsoleOutputCP();
                FreeConsole();
            }
            if (codePage == 65001) return new UTF8Encoding(encoderShouldEmitUTF8Identifier: false);
            return Encoding.GetEncoding(codePage == 0 ? CultureInfo.CurrentCulture.TextInfo.OEMCodePage : (int)codePage);
        }

        static Assembly LoadEmbedded(string name)
        {
            using (var stream = typeof(Program).Assembly.GetManifestResourceStream(name))
            {
                if (stream == null) return null;
                var bytes = new MemoryStream();
                stream.CopyTo(bytes);
                return Assembly.Load(bytes.ToArray());
            }
        }
    }

    static class Text
    {
        static readonly bool Spanish = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "es";
        public static string Of(string en, string es) => Spanish ? es : en;
    }
}
