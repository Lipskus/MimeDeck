using System.Security.Cryptography.X509Certificates;
using Outlook = Microsoft.Office.Interop.Outlook;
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

        readonly Outlook.NameSpace session;
        readonly CheckBox contacts = new CheckBox { AutoSize = true };
        readonly FlowLayoutPanel bar = new FlowLayoutPanel { Dock = DockStyle.Top, AutoSize = true, Padding = new Padding(6) };
        readonly Button apply = new Button { AutoSize = true, Enabled = false };
        readonly Button sync = new Button { AutoSize = true, Enabled = false };
        string path;
        bool busy, stop;
        static bool Blocked(string name)
        {
            return !object.Equals(Microsoft.Win32.Registry.GetValue(
                @"HKEY_LOCAL_MACHINE\SOFTWARE\Policies\MimeDeck", name, 0) ?? 0, 0);
        }

        public AuditDialog(Outlook.NameSpace session, string[] addresses = null)
        {
            Text = "MimeDeck  •  " + T("Certificate audit", "Audyt certyfikatów");
            Font = new Font("Segoe UI", 10);
            StartPosition = FormStartPosition.CenterScreen;
            MinimumSize = new Size(720, 420);
            Size = new Size(1080, 620);
            this.session = session;
            using (var stream = typeof(AuditDialog).Assembly.GetManifestResourceStream("MimeDeck.png"))
            using (var image = Image.FromStream(stream))
                bar.Controls.Add(new PictureBox { Image = new Bitmap(image, 44, 44), Width = 48, Height = 46 });
            choose.Text = T("Compare folder…", "Porównaj folder…");
            choose.Click += Compare;
            bar.Controls.Add(choose);
            apply.Text = T("Import selection", "Importuj zaznaczone");
            sync.Text = T("Sync all", "Synchronizuj wszystkie");
            contacts.Text = T("Also update contacts", "Aktualizuj też kontakty");
            apply.Click += (s,e) => Apply(false);
            sync.Click += (s,e) => Apply(true);
            bar.Controls.AddRange(new Control[] { apply, sync, contacts });
            FormClosing += (s,e) => { if (busy) { stop = true; e.Cancel = true; } };
            if (addresses != null)
            {
                Text = T("MimeDeck • Recipients", "MimeDeck • Odbiorcy");
                bar.Visible = false;
                Shown += (s,e) => Check(addresses);
            }
            else if (pl) grid.CellFormatting += (s,e) => {
                if (e.Value is string && (grid.Columns[e.ColumnIndex].DataPropertyName == "Store" ||
                    grid.Columns[e.ColumnIndex].DataPropertyName == "Status"))
                {
                    var value = (string)e.Value;
                    e.Value = Polish(value.TrimEnd(' ', '*')) + (value.EndsWith("*") ? " *" : "");
                }
            };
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
                case "Multiple": return "Kilka certyfikatów";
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

        async void Check(string[] addresses)
        {
            var token = closing.Token;
            summary.Text = T("Checking…", "Sprawdzanie…");
            try
            {
                var result = await Task.Run(() => {
                    using (var store = new X509Store(StoreName.AddressBook, StoreLocation.CurrentUser))
                    {
                        store.Open(OpenFlags.ReadOnly);
                        var certs = store.Certificates;
                        try
                        {
                            return addresses.Select(address => {
                                token.ThrowIfCancellationRequested();
                                var state = Sync.Recipient(address, certs, DateTime.UtcNow, Sync.Trusted);
                                return new { Email = address, Status = pl ? Polish(state) : state };
                            }).ToList();
                        }
                        finally { foreach (var c in certs) c.Dispose(); }
                    }
                }, token);
                if (token.IsCancellationRequested) return;
                grid.DataSource = result;
                summary.Text = addresses.Length == 0 ? T("Add recipients first.", "Najpierw dodaj odbiorców.") :
                    T("Valid Windows store matches only. Outlook may select differently. Groups are not expanded.",
                      "Tylko poprawne certyfikaty w magazynie Windows. Outlook może wybrać inaczej. Grupy nie są rozwijane.");
            }
            catch (Exception e) { if (!token.IsCancellationRequested) summary.Text = e.Message; }
        }

        async void Apply(bool all)
        {
            var selected = (all ? grid.Rows.Cast<DataGridViewRow>() : grid.SelectedRows.Cast<DataGridViewRow>())
                .Select(r => (Finding)r.DataBoundItem).Where(Sync.Eligible)
                .Where(r => r.Store == "Missing" || contacts.Checked).ToList();
            if (selected.Count == 0)
            {
                summary.Text = T("No eligible changes.", "Brak zmian do zastosowania.");
                return;
            }
            var prompt = T("Check trust online and import into Other People? ", "Sprawdzić zaufanie online i zaimportować do magazynu Inne osoby? ") +
                selected.Count + (contacts.Checked ? T("\nAlso update matching Outlook contacts.", "\nZaktualizuj też pasujące kontakty Outlook.") : "") +
                "\n\n" + string.Join("\n", selected.Take(10).Select(x => x.Email + " • " + x.File)) +
                (selected.Count > 10 ? "\n…" : "");
            if (MessageBox.Show(this, prompt, "MimeDeck", MessageBoxButtons.YesNo, MessageBoxIcon.Question,
                MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
            stop = false;
            busy = true;
            bar.Enabled = grid.Enabled = false;
            int added = 0, linked = 0, failed = 0;
            try
            {
                foreach (var row in selected)
                {
                    if (stop) break;
                    summary.Text = row.File + T(" • Close to stop", " • Zamknij, aby zatrzymać");
                    string stage = T("File or trust", "Plik lub zaufanie");
                    row.Result = "";
                    try
                    {
                        var der = await Task.Run(() => Sync.Verify(path, row, DateTime.UtcNow, Sync.Trusted));
                        if (stop) break;
                        stage = T("Store", "Magazyn");
                        if (Blocked("DisableImport")) throw new UnauthorizedAccessException();
                        bool changed;
                        using (var store = new X509Store(StoreName.AddressBook, StoreLocation.CurrentUser))
                        {
                            store.Open(OpenFlags.ReadWrite);
                            changed = Sync.Add(store, der);
                        }
                        if (changed) added++;
                        row.Store = "Present";
                        row.Result = changed ? T("Imported", "Zaimportowano") : T("Present", "Jest");
                        if (contacts.Checked)
                        {
                            stage = T("Contact", "Kontakt");
                            if (Blocked("DisableContacts")) throw new UnauthorizedAccessException();
                            if (OutlookBridge.Append(session, row.Email, der))
                            {
                                linked++;
                                row.Result += T(" + updated contact", " + zaktualizowano kontakt");
                            }
                            else row.Result += T(" + unchanged contact", " + kontakt bez zmian");
                        }
                    }
                    catch (Exception e)
                    {
                        failed++;
                        row.Result += " " + stage + T(" failed ", " — błąd ") + e.GetType().Name;
                    }
                    grid.Refresh();
                }
                summary.Text = (stop ? T("Stopped. ", "Zatrzymano. ") : "") + T("Added to Windows", "Dodano do Windows") + " " + added +
                    T(" · Contacts updated ", " · Zmieniono kontaktów ") + linked + T(" · Errors ", " · Błędy ") + failed;
            }
            finally { busy = false; bar.Enabled = grid.Enabled = true; }
        }

        async void Compare(object sender, EventArgs args)
        {

            using (var folder = new FolderBrowserDialog { ShowNewFolderButton = false })
            {
                if (folder.ShowDialog(this) != DialogResult.OK) return;
                path = folder.SelectedPath;
            }
            grid.DataSource = null;
            choose.Enabled = apply.Enabled = sync.Enabled = false;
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
                contacts.Checked = false;
                contacts.Enabled = !Blocked("DisableContacts");
                apply.Enabled = sync.Enabled = !Blocked("DisableImport") && rows.Any(Sync.Eligible);
                grid.DataSource = rows;
                string[] names = { T("File","Plik"), "Email", T("Status","Stan"), T("Store","Magazyn"),
                    T("Expires","Wygasa"), T("Issuer","Wystawca"), "SHA-256", T("Result","Wynik") };
                foreach (DataGridViewColumn c in grid.Columns) c.HeaderText = names[c.Index];
                grid.Columns["Result"].DisplayIndex = 2;
                grid.ClearSelection();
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
