using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using System.Text;
using System.Threading;

namespace MimeDeck
{
    public sealed class Finding
    {
        public string File { get; set; }
        public string Email { get; set; }
        public string Status { get; set; }
        public string Store { get; set; }
        public DateTime? Expires { get; set; }
        public string Issuer { get; set; }
        public string Sha256 { get; set; }
        public string Result { get; set; }
    }

    public static class Audit
    {
        const int MaxBytes = 1024 * 1024;
        const string Begin = "-----BEGIN CERTIFICATE-----";
        const string End = "-----END CERTIFICATE-----";

        public static string Fingerprint(X509Certificate2 cert)
        {
            using (var sha = SHA256.Create())
                return BitConverter.ToString(sha.ComputeHash(cert.RawData)).Replace("-", "");
        }

        public static HashSet<string> Contacts()
        {
            var result = new HashSet<string>();
            using (var store = new X509Store(StoreName.AddressBook, StoreLocation.CurrentUser))
            {
                store.Open(OpenFlags.ReadOnly | OpenFlags.OpenExistingOnly);
                foreach (var cert in store.Certificates)
                    using (cert) result.Add(Fingerprint(cert));
            }
            return result;
        }

        // Accept a single public certificate only. Never pass a PFX to the importer.
        internal static X509Certificate2 Read(string path)
        {
            byte[] bytes;
            using (var file = File.OpenRead(path))
            {
                if (file.Length < 1 || file.Length > MaxBytes) throw new InvalidDataException();
                using (var reader = new BinaryReader(file))
                    bytes = reader.ReadBytes((int)file.Length);
            }
            if (bytes.Length == 0) throw new InvalidDataException();
            if (bytes[0] != 0x30)
            {
                var pem = Encoding.ASCII.GetString(bytes).Trim();
                if (!pem.StartsWith(Begin, StringComparison.Ordinal) ||
                    !pem.EndsWith(End, StringComparison.Ordinal)) throw new InvalidDataException();
                bytes = Convert.FromBase64String(pem.Substring(Begin.Length, pem.Length - Begin.Length - End.Length));
            }
            if (bytes.Length == 0 || X509Certificate2.GetCertContentType(bytes) != X509ContentType.Cert)
                throw new InvalidDataException();
            var cert = new X509Certificate2(bytes);
            if (cert.HasPrivateKey || !bytes.SequenceEqual(cert.RawData))
            {
                cert.Dispose();
                throw new InvalidDataException();
            }
            return cert;
        }

        internal static string Inspect(X509Certificate2 cert, string email, DateTime utc)
        {
            var extensions = cert.Extensions.Cast<X509Extension>().ToArray();
            if (extensions.OfType<X509BasicConstraintsExtension>().Any(x => x.CertificateAuthority)) return "CA";
            if (string.IsNullOrEmpty(email)) return "No email";
            if (extensions.OfType<X509EnhancedKeyUsageExtension>().Any(eku =>
                !eku.EnhancedKeyUsages.Cast<Oid>().Any(x => x.Value == "1.3.6.1.5.5.7.3.4" || x.Value == "2.5.29.37.0")))
                return "Wrong purpose";
            if (extensions.OfType<X509KeyUsageExtension>().Any(ku =>
                (ku.KeyUsages & (X509KeyUsageFlags.KeyEncipherment | X509KeyUsageFlags.KeyAgreement)) == 0))
                return "No encryption";
            if (utc < cert.NotBefore.ToUniversalTime()) return "Not yet valid";
            var expiry = cert.NotAfter.ToUniversalTime();
            if (utc > expiry) return "Expired";
            return expiry <= utc.AddDays(30) ? "Expires soon" : "In date";
        }

        public static List<Finding> Scan(string folder, ISet<string> contacts, DateTime utc, CancellationToken token)
        {
            var result = new List<Finding>();
            var seen = new HashSet<string>();
            foreach (var path in Directory.EnumerateFiles(folder))
            {
                token.ThrowIfCancellationRequested();
                var ext = Path.GetExtension(path).ToLowerInvariant();
                if (ext != ".cer" && ext != ".crt" && ext != ".pem") continue;
                if (result.Count >= 2000) throw new InvalidOperationException("2000");
                var row = new Finding { File = Path.GetFileName(path) };
                result.Add(row);
                try
                {
                    if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
                        throw new InvalidDataException();
                    using (var cert = Read(path))
                    {
                        row.Sha256 = Fingerprint(cert);
                        row.Email = cert.GetNameInfo(X509NameType.EmailName, false);
                        row.Issuer = cert.GetNameInfo(X509NameType.SimpleName, true);
                        row.Expires = cert.NotAfter;
                        row.Status = Inspect(cert, row.Email, utc);
                        row.Store = contacts == null ? "Unknown" : contacts.Contains(row.Sha256) ? "Present" : "Missing";
                        if (!seen.Add(row.Sha256)) row.Status += " *";
                    }
                }
                catch (Exception e) when (e is IOException || e is UnauthorizedAccessException ||
                    e is InvalidDataException || e is CryptographicException || e is ArgumentException || e is FormatException)
                {
                    row.Status = "Unreadable";
                }
            }
            return result;
        }
    }
}
