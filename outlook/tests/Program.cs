using MimeDeck;
using System;
using System.IO;
using System.Linq;
using System.Security.Cryptography.X509Certificates;
using System.Threading;
using System.Collections.Generic;

class Tests
{
    static void Check(bool ok, string name)
    {
        if (!ok) throw new Exception(name);
        Console.WriteLine("PASS " + name);
    }

    static void Main(string[] args)
    {
        var fixtures = args[0];
        var temp = Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString());
        Directory.CreateDirectory(temp);
        try
        {
            var src = Path.Combine(fixtures, "sources");
            foreach (var f in Directory.GetFiles(src)) File.Copy(f, Path.Combine(temp, Path.GetFileName(f)));
            File.Copy(Path.Combine(src, "IT", "duplicate.cer"), Path.Combine(temp, "copy.pem"));
            File.Copy(Path.Combine(fixtures, "own.p12"), Path.Combine(temp, "private.cer"));
            File.WriteAllText(Path.Combine(temp, "bundle.crt"), File.ReadAllText(Path.Combine(temp, "copy.pem")) +
                File.ReadAllText(Path.Combine(fixtures, "ca.pem")));
            File.WriteAllBytes(Path.Combine(temp, "big.crt"), new byte[1048577]);
            using (var cert = new X509Certificate2(Path.Combine(src, "recipient.cer")))
            {
                var set = new HashSet<string> { Audit.Fingerprint(cert) };
                var at = cert.NotBefore.ToUniversalTime().AddDays(1);
                var rows = Audit.Scan(temp, set, at, CancellationToken.None);
                var matches = rows.Where(x => x.Store == "Present").ToArray();
                Check(matches.Length == 2 && matches.All(x => x.Email == "recipient@example.com"), "DER and PEM match");
                Check(matches.Count(x => x.Status == "In date *") == 1, "duplicate");
                Check(rows.Single(x => x.File == "root.cer").Status == "CA", "CA");
                Check(rows.Single(x => x.File == "untrusted.cer").Store == "Missing", "missing");
                Check(rows.All(x => !x.File.EndsWith(".p12")), "exclude private extension");
                foreach (var name in new[] {"bad.cer", "private.cer", "bundle.crt", "big.crt"})
                    Check(rows.Single(x => x.File == name).Status == "Unreadable", name);
                foreach (int day in new[] {-2, 70, 100})
                {
                    var row = Audit.Scan(temp, null, at.AddDays(day), CancellationToken.None).First(x => x.Email == "recipient@example.com");
                    Check(row.Store == "Unknown" && row.Status == (day < 0 ? "Not yet valid" : day == 70 ? "Expires soon" : "Expired"), "date " + day);
                }
                try { Audit.Scan(temp, set, at, new CancellationToken(true)); throw new Exception("cancel"); }
                catch (OperationCanceledException) { Check(true, "cancel"); }
            }
        }
        finally { Directory.Delete(temp, true); }
    }
}
