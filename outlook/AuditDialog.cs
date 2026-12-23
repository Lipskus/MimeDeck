using System;
using System.Drawing;
using System.Globalization;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace MimeDeck
{
    sealed class AuditDialog : Form
    {
        readonly Button choose = new Button { AutoSize = true, Height = 34 };
        readonly Label summary = new Label { Dock = DockStyle.Bottom, Height = 50, Padding = new Padding(8), AutoEllipsis = true };
        readonly DataGridView grid = new DataGridView {
            Dock = DockStyle.Fill, ReadOnly = true, AllowUserToAddRows = false, AllowUserToDeleteRows = false,
            RowHeadersVisible = false, SelectionMode = DataGridViewSelectionMode.FullRowSelect,
            BackgroundColor = SystemColors.Window, BorderStyle = BorderStyle.FixedSingle,
            AutoSizeColumnsMode = DataGridViewAutoSizeColumnsMode.DisplayedCells
        };
        readonly CancellationTokenSource closing = new CancellationTokenSource();
        readonly bool pl = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName == "pl";
        string T(string en, string polish) { return pl ? polish : en; }

        public AuditDialog()
        {
            Text = "MimeDeck  •  " + T("Certificate audit", "Audyt certyfikatów");
            Font = new Font("Segoe UI", 10);
            StartPosition = FormStartPosition.CenterScreen;
            MinimumSize = new Size(720, 420);
            Size = new Size(1080, 620);
            var bar = new FlowLayoutPanel { Dock = DockStyle.Top, Height = 64, Padding = new Padding(6) };
            using (var stream = typeof(AuditDialog).Assembly.GetManifestResourceStream("MimeDeck.png"))
            using (var image = Image.FromStream(stream))
                bar.Controls.Add(new PictureBox { Image = new Bitmap(image, 44, 44), Width = 48, Height = 46 });
            choose.Text = T("Compare folder…", "Porównaj folder…");
            choose.Click += Compare;
            bar.Controls.Add(choose);
            bar.Controls.Add(new Label { AutoSize = true, Padding = new Padding(8,10,0,0),
                Text = T("Read only  /  Current user · Other People", "Tylko odczyt  /  Bieżący użytkownik · Inne osoby") });
            summary.Text = T("Choose a local or SMB folder with public certificates. Subfolders are skipped.",
                "Wybierz folder lokalny lub SMB z certyfikatami publicznymi. Podfoldery są pomijane.");
            Controls.Add(grid);
            Controls.Add(summary);
            Controls.Add(bar);
            FormClosed += (s, e) => closing.Cancel();
        }

        static string Polish(string text)
        {
            switch (text)
            {
                case "Missing": return "Brak";
                case "Present": return "Jest";
                case "Unknown": return "Nie ustalono";
                case "No email": return "Brak adresu";
                case "Wrong purpose": return "Inne przeznaczenie";
                case "No encryption": return "Bez szyfrowania";
                case "Not yet valid": return "Jeszcze nieważny";
                case "Expired": return "Wygasł";
                case "Expires soon": return "Wygasa w ciągu 30 dni";
                case "In date": return "W okresie ważności";
                case "Unreadable": return "Nie można odczytać";
                default: return text;
            }
        }

        async void Compare(object sender, EventArgs args)
        {
            string path;
            using (var folder = new FolderBrowserDialog { ShowNewFolderButton = false })
            {
                if (folder.ShowDialog(this) != DialogResult.OK) return;
                path = folder.SelectedPath;
            }
            grid.DataSource = null;
            choose.Enabled = false;
            summary.Text = T("Checking…", "Sprawdzanie…");
            var token = closing.Token;
            bool unavailable = false;
            try
            {
                var rows = await Task.Run(() => {
                    System.Collections.Generic.HashSet<string> store = null;
                    try { store = Audit.Contacts(); }
                    catch (Exception e) when (e is System.Security.Cryptography.CryptographicException ||
                        e is System.Security.SecurityException || e is UnauthorizedAccessException) { unavailable = true; }
                    return Audit.Scan(path, store, DateTime.UtcNow, token);
                }, token);
                if (token.IsCancellationRequested) return;
                if (pl)
                    foreach (var row in rows)
                    {
                        row.Store = Polish(row.Store);
                        row.Status = Polish(row.Status.TrimEnd(' ', '*')) + (row.Status.EndsWith("*") ? " *" : "");
                    }
                grid.DataSource = rows;
                string[] names = { T("File","Plik"), "Email", T("Status","Stan"), T("Store","Magazyn"),
                    T("Expires","Wygasa"), T("Issuer","Wystawca"), "SHA-256" };
                foreach (DataGridViewColumn c in grid.Columns) c.HeaderText = names[c.Index];
                summary.Text = (unavailable ? T("Store unavailable. ", "Magazyn niedostępny. ") : "") +
                    rows.Count + T(" files. * Duplicate. Dates and store matches do not establish trust or confirm Outlook's selection.",
                    " plików. * Duplikat. Daty i zgodność z magazynem nie potwierdzają zaufania ani wyboru certyfikatu przez Outlook.");
            }
            catch (Exception e)
            {
                if (!token.IsCancellationRequested)
                    summary.Text = T("Audit failed. Check access and the 2,000 file limit.", "Błąd audytu. Sprawdź dostęp i limit 2000 plików.") +
                        " (" + e.GetType().Name + ")";
            }
            finally { if (!token.IsCancellationRequested) choose.Enabled = true; }
        }
    }
}
