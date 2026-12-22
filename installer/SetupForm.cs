using System;
using System.Drawing;
using System.Reflection;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace VoiceSender
{
    sealed class SetupForm : Form
    {
        readonly Label status = new Label { AutoSize = true, MaximumSize = new Size(380, 0), Margin = new Padding(0, 0, 0, 16) };
        readonly Button install = MakeButton();
        readonly Button uninstall = MakeButton();
        bool busy;

        public int ExitCode { get; private set; }

        public SetupForm(bool uninstalling)
        {
            Text = "WhatsApp Voice Sender";
            Icon = Icon.ExtractAssociatedIcon(Assembly.GetExecutingAssembly().Location);
            Font = new Font("Segoe UI", 9.75f);
            AutoScaleMode = AutoScaleMode.Dpi;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = MinimizeBox = false;
            StartPosition = FormStartPosition.CenterScreen;
            AutoSize = true;
            AutoSizeMode = AutoSizeMode.GrowAndShrink;
            Padding = new Padding(20);

            var title = new Label { Text = "WhatsApp Voice Sender " + Setup.Version, AutoSize = true, Font = new Font(Font.FontFamily, 14f), Margin = new Padding(0, 0, 0, 8) };
            var buttons = new FlowLayoutPanel { AutoSize = true, Margin = Padding.Empty };
            buttons.Controls.AddRange(new Control[] { install, uninstall });
            var layout = new TableLayoutPanel { AutoSize = true, ColumnCount = 1, Dock = DockStyle.Fill };
            layout.Controls.AddRange(new Control[] { title, status, buttons });
            Controls.Add(layout);

            install.Click += async (_, __) => await Run(setup => setup.Install());
            uninstall.Click += async (_, __) => await Run(setup => setup.Uninstall());
            uninstall.Text = VoiceSender.Text.Of("Uninstall", "Desinstalar");
            FormClosing += (_, e) => e.Cancel = busy;
            ShowState();
            if (uninstalling)
            {
                install.Visible = false;
                AcceptButton = uninstall;
            }
        }

        static Button MakeButton() => new Button { AutoSize = true, Padding = new Padding(10, 4, 10, 4), Margin = new Padding(0, 0, 8, 0) };

        void ShowState()
        {
            var installed = Setup.InstalledVersion;
            install.Text = installed == null ? VoiceSender.Text.Of("Install", "Instalar")
                : installed == Setup.Version ? VoiceSender.Text.Of("Reinstall", "Reinstalar")
                : VoiceSender.Text.Of("Update", "Actualizar");
            uninstall.Visible = installed != null;
            AcceptButton = install;
            status.Text = (installed == null
                    ? VoiceSender.Text.Of("Adds Voice Sender to WhatsApp Desktop, for your user only.", "Añade Voice Sender a WhatsApp de escritorio, solo para tu usuario.")
                    : VoiceSender.Text.Of($"Version {installed} is installed.", $"Tienes instalada la versión {installed}."))
                + (Setup.WhatsAppRunning
                    ? "\n\n" + VoiceSender.Text.Of("WhatsApp will close and open again. Finish any call or unsent message first.", "WhatsApp se cerrará y se volverá a abrir. Termina antes las llamadas o mensajes a medias.")
                    : "");
        }

        async Task Run(Func<Setup, Task> action)
        {
            busy = true;
            install.Enabled = uninstall.Enabled = false;
            UseWaitCursor = true;
            string result;
            try
            {
                await action(new Setup(line => status.Text = line));
                result = status.Text;
                ExitCode = 0;
            }
            catch (Exception ex)
            {
                result = ex.Message;
                ExitCode = 1;
            }
            busy = false;
            UseWaitCursor = false;
            install.Enabled = uninstall.Enabled = true;
            ShowState();
            status.Text = result;
        }
    }
}
